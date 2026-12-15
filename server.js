const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const os = require('os');
const path = require('path');
const { randomInt } = require('crypto'); // SECURITY: CSPRNG for room ID generation
const { LudoEngine, COLORS } = require('./lib/ludo-engine.js');

const app = express();
const server = http.createServer(app);

// --- SECURITY: HTTP security headers via helmet ---
// Prevents clickjacking, MIME sniffing, XSS, and enforces CSP on all responses.
let helmet;
try {
  helmet = require('helmet');
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc:  ["'self'"],
        scriptSrc:   ["'self'", "https://cdn.jsdelivr.net", "https://webrtc.github.io"],
        styleSrc:    ["'self'", "https://fonts.googleapis.com", "'unsafe-inline'"],
        fontSrc:     ["'self'", "https://fonts.gstatic.com"],
        connectSrc:  ["'self'", "ws:", "wss:"],
        imgSrc:      ["'self'", "data:"],
        frameSrc:    ["'none'"],
        // The game is served over plain HTTP on the LAN; upgrading would make other
        // devices request scripts/styles over HTTPS and fail to load the page.
        upgradeInsecureRequests: null,
      },
    },
    strictTransportSecurity: false,
    crossOriginEmbedderPolicy: false, // Required: WebRTC voice chat will break otherwise
  }));
  console.log('🛡️  Helmet security headers enabled');
} catch (e) {
  console.warn('⚠️  helmet not installed — run `npm install helmet` to enable HTTP security headers');
}

// --- SECURITY: Restrict CORS to known origins. Use env var in production. ---
// Set ALLOWED_ORIGIN env var when deploying (e.g. https://yourdomain.com).
// For LAN usage with no env var, we fall back to allowing any same-network origin
// via wildcard — acceptable for a local-only deployment.
const CORS_ORIGIN = process.env.ALLOWED_ORIGIN || '*';

const io = new Server(server, {
  cors: {
    origin: CORS_ORIGIN,
    methods: ['GET', 'POST']
  }
});

const DEFAULT_PORT = parseInt(process.env.PORT, 10) || 3000;

// Serve static web app from public directory
app.use(express.static(path.join(__dirname, 'public')));

// Helper to find local physical IPv4 network address (filters out vEthernet/WSL/VirtualBox)
function getLocalIpAddress() {
  const interfaces = os.networkInterfaces();
  let candidate = null;

  for (const devName in interfaces) {
    const isVirtual = /vEthernet|WSL|Virtual|VMware|Hyper-V|Loopback|Default Switch|OpenVPN/i.test(devName);
    const iface = interfaces[devName];

    for (let i = 0; i < iface.length; i++) {
      const alias = iface[i];
      if (alias.family === 'IPv4' && !alias.internal && alias.address !== '127.0.0.1') {
        if (!isVirtual && (alias.address.startsWith('192.168.') || alias.address.startsWith('10.') || alias.address.startsWith('172.16.'))) {
          return alias.address;
        }
        if (!isVirtual && !candidate) {
          candidate = alias.address;
        }
      }
    }
  }

  if (candidate) return candidate;

  for (const devName in interfaces) {
    const iface = interfaces[devName];
    for (let i = 0; i < iface.length; i++) {
      const alias = iface[i];
      if (alias.family === 'IPv4' && !alias.internal && alias.address !== '127.0.0.1') {
        return alias.address;
      }
    }
  }

  return 'localhost';
}

const LAN_IP = getLocalIpAddress();
let currentPort = DEFAULT_PORT;

// Map of roomId -> LudoEngine
const rooms = new Map();
// Map of socketId -> { roomId, role: 'player'|'spectator', color }
const socketMap = new Map();
// Map of roomId -> { active, endsAt, scores: Map<socketId, { name, score }>, timer }
const santaGames = new Map();

// --- SECURITY: Allowed color values (used to whitelist all color-based inputs) ---
const VALID_COLORS = new Set(['red', 'green', 'yellow', 'blue']);

// --- SECURITY: Input length limits ---
const MAX_NAME_LEN    = 24;   // player display names
const MAX_MSG_LEN     = 300;  // chat messages
const MAX_EMOTE_LEN   = 10;   // emoji string (a single emoji can be up to 8 bytes)
const MAX_ROOM_ID_LEN = 6;    // room codes are exactly 6 chars
const EMPTY_ROOM_TTL_MS = 30 * 60 * 1000; // delete rooms nobody is connected to after 30 min

function normalizeRoomId(roomId) {
  return typeof roomId === 'string' ? roomId.toUpperCase().trim().slice(0, MAX_ROOM_ID_LEN) : '';
}

function asObject(payload) {
  return payload && typeof payload === 'object' ? payload : {};
}

function deleteRoom(roomId, message) {
  const game = rooms.get(roomId);
  if (!game) return;
  if (game.cleanupTimer) clearTimeout(game.cleanupTimer);
  const santa = santaGames.get(roomId);
  if (santa && santa.timer) clearTimeout(santa.timer);
  santaGames.delete(roomId);
  game.destroy();
  io.to(roomId).emit('room-deleted', { message });
  io.socketsLeave(roomId);
  for (const [sid, entry] of socketMap) {
    if (entry.roomId === roomId) socketMap.delete(sid);
  }
  rooms.delete(roomId);
}

function scheduleEmptyRoomCleanup(roomId) {
  const game = rooms.get(roomId);
  if (!game || game.hasActiveUsers()) return;
  if (game.cleanupTimer) clearTimeout(game.cleanupTimer);
  game.cleanupTimer = setTimeout(() => {
    const current = rooms.get(roomId);
    if (current === game && !game.hasActiveUsers()) {
      console.log(`🧹 Room ${roomId} removed after being empty for ${EMPTY_ROOM_TTL_MS / 60000} minutes`);
      deleteRoom(roomId, 'This room was closed because it was empty.');
    }
  }, EMPTY_ROOM_TTL_MS);
}

// Helper to generate a 6-character Room ID using a CSPRNG
// SECURITY: crypto.randomInt() is cryptographically secure (unlike Math.random()).
// 6 chars from a 32-char alphabet = 32^6 ≈ 1 billion combinations, brute-force resistant.
function generateRoomId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id = '';
  for (let i = 0; i < 6; i++) {
    id += chars[randomInt(0, chars.length)];
  }
  return id;
}

// Broadcast game state to room (players & spectators)
function broadcastGameState(roomId) {
  const game = rooms.get(roomId);
  if (!game) return;

  const state = game.getState();
  io.to(roomId).emit('game-state', state);
}
// Helper to extract clean IPv4 client IP address
function getClientIp(socket) {
  let ip = socket.handshake.address || (socket.request && socket.request.connection && socket.request.connection.remoteAddress) || '';
  if (ip.startsWith('::ffff:')) {
    ip = ip.substring(7);
  }
  if (ip === '::1') {
    ip = '127.0.0.1';
  }
  return ip;
}

// Socket IO Event Routing
io.on('connection', (socket) => {
  // Every handler is wrapped so a malformed payload (e.g. `socket.emit('roll-dice')` with no
  // object) can never throw out of the listener and crash the whole server process.
  const handle = (event, fn) => {
    socket.on(event, (...args) => {
      const cb = typeof args[args.length - 1] === 'function' ? args.pop() : null;
      const reply = (data) => { if (cb) cb(data); };
      try {
        fn(args[0], reply);
      } catch (err) {
        console.error(`Error handling "${event}":`, err);
        reply({ success: false, message: 'Server error' });
      }
    });
  };

  // Room the socket is currently mapped to (players/spectators can only act inside it)
  const getMyRoom = () => {
    const user = socketMap.get(socket.id);
    if (!user) return {};
    const game = rooms.get(user.roomId);
    return game ? { user, game, roomId: user.roomId } : {};
  };

  // When switching rooms, release the seat/spectator spot in the previous one so this socket
  // stops receiving that room's broadcasts.
  const leaveCurrentRoom = (nextRoomId) => {
    const user = socketMap.get(socket.id);
    if (!user || user.roomId === nextRoomId) return;
    const oldGame = rooms.get(user.roomId);
    socket.to(user.roomId).emit('webrtc-leave', { socketId: socket.id });
    socket.leave(user.roomId);
    socketMap.delete(socket.id);
    if (oldGame) {
      oldGame.removePlayer(socket.id);
      oldGame.removeSpectator(socket.id);
      broadcastGameState(user.roomId);
      scheduleEmptyRoomCleanup(user.roomId);
    }
  };

  const getSenderInfo = (game, user) => {
    if (user.role === 'player' && game.players[user.color]) {
      return { name: game.players[user.color].name, color: user.color };
    }
    if (game.spectators.has(socket.id)) {
      return { name: game.spectators.get(socket.id).name, color: 'spectator' };
    }
    return { name: 'Guest', color: 'spectator' };
  };

  // Get active rooms list (ONLY returns rooms where the requesting user is a part of as host/player/spectator)
  handle('get-rooms', (payload, reply) => {
    const { playerId, name } = asObject(payload);
    const safePlayerId = typeof playerId === 'string' ? playerId.slice(0, 64) : null;
    const safeName = typeof name === 'string' ? name.slice(0, MAX_NAME_LEN) : null;

    const list = Array.from(rooms.values())
      .filter(r => r.isUserInRoom(safePlayerId, safeName, socket.id))
      .map(r => {
        const existingPlayer = r.findPlayerToReconnect(safePlayerId, safeName);
        const isSpectator = r.spectators.has(socket.id);
        return {
          id: r.roomId,
          roomId: r.roomId,
          status: r.status,
          playerCount: COLORS.filter(c => r.players[c] !== null).length,
          spectatorsCount: r.spectators.size,
          hasReconnectSlot: !!existingPlayer || isSpectator,
          isSpectator,
          isHost: (!!safePlayerId && r.hostPlayerId === safePlayerId) || r.hostSocketId === socket.id,
          reconnectName: existingPlayer ? existingPlayer.name : null,
          reconnectColor: existingPlayer ? existingPlayer.color : null
        };
      });
    reply(list);
  });

  // Get available colors for joining a room
  handle('get-room-colors', (roomIdArg, reply) => {
    const roomId = normalizeRoomId(roomIdArg);
    const game = rooms.get(roomId);
    if (!game) {
      reply({ success: false, message: 'Room not found', availableColors: [] });
      return;
    }

    const availableColors = [];
    const takenColors = [];
    for (const c of COLORS) {
      if (!game.players[c] || game.players[c].isBot) {
        availableColors.push(c);
      } else {
        takenColors.push(c);
      }
    }

    reply({ success: true, roomId, status: game.status, availableColors, takenColors });
  });

  // Create Room
  handle('create-room', (payload, reply) => {
    const { name, color, turnTimerDuration, botCount, playerId, voiceEnabled } = asObject(payload);
    // --- SECURITY: Validate & sanitize inputs ---
    const safeName = (typeof name === 'string' ? name.trim() : 'Player').slice(0, MAX_NAME_LEN) || 'Player';
    const safeColor = VALID_COLORS.has(color) ? color : 'red';
    const safeBotCount = Math.max(0, Math.min(3, parseInt(botCount, 10) || 0));
    const safeTurnTimer = Math.max(0, Math.min(300, parseInt(turnTimerDuration, 10) || 0));
    const safePlayerId = (typeof playerId === 'string' ? playerId.slice(0, 64) : null);
    const safeVoiceEnabled = voiceEnabled !== false;

    let roomId = generateRoomId();
    while (rooms.has(roomId)) {
      roomId = generateRoomId();
    }

    const game = new LudoEngine(roomId, { turnTimerDuration: safeTurnTimer, botCount: safeBotCount, voiceEnabled: safeVoiceEnabled });

    // Attach bot action, auto-move & state change listeners
    game.onBotAction = (action) => {
      io.to(roomId).emit('bot-action', action);
      broadcastGameState(roomId);
    };

    game.onAutoMove = ({ result }) => {
      io.to(roomId).emit('token-moved', result);
      broadcastGameState(roomId);
    };

    game.onStateChange = () => {
      broadcastGameState(roomId);
    };

    // Add player with unique playerId tracking
    const clientIp = getClientIp(socket);
    const result = game.addPlayer(socket.id, safeName, safeColor, clientIp, safePlayerId);
    if (!result.success) {
      reply(result);
      return;
    }

    leaveCurrentRoom(roomId);
    rooms.set(roomId, game);
    socket.join(roomId);

    // Sync initial bots specified by host
    game.syncBotSlots();

    socketMap.set(socket.id, { roomId, role: 'player', color: result.color });

    console.log(`🎮 Room ${roomId} created by ${safeName} (${result.color}) IP: ${clientIp}`);

    // SECURITY: lanUrl is returned ONLY to the host (creator), not broadcast to all clients
    reply({ success: true, roomId, color: result.color, voiceEnabled: game.voiceEnabled, lanUrl: `http://${LAN_IP}:${currentPort}` });

    broadcastGameState(roomId);
  });

  // Delete / Close Room (Host only)
  handle('delete-room', (payload, reply) => {
    const { roomId: roomIdArg, playerId } = asObject(payload);
    const roomId = normalizeRoomId(roomIdArg);
    const game = rooms.get(roomId);

    if (!game) {
      reply({ success: false, message: 'Room not found' });
      return;
    }

    const isHostSocket = game.hostSocketId === socket.id;
    const isHostPlayer = typeof playerId === 'string' && !!game.hostPlayerId && game.hostPlayerId === playerId;
    if (!isHostSocket && !isHostPlayer) {
      reply({ success: false, message: 'Only the host can delete this room.' });
      return;
    }

    deleteRoom(roomId, 'The host has closed this room.');
    console.log(`🗑️ Room ${roomId} deleted by host`);
    reply({ success: true });
  });

  // Join Room (Player or Spectator with unique playerId & Username Reconnection Support)
  handle('join-room', (payload, reply) => {
    const { roomId: roomIdArg, name, color, asSpectator, playerId } = asObject(payload);
    // --- SECURITY: Validate & sanitize inputs ---
    const roomId = normalizeRoomId(roomIdArg);
    const safeName = (typeof name === 'string' ? name.trim() : 'Player').slice(0, MAX_NAME_LEN) || 'Player';
    const safeColor = VALID_COLORS.has(color) ? color : null;
    const safePlayerId = (typeof playerId === 'string' ? playerId.slice(0, 64) : null);
    const game = rooms.get(roomId);

    if (!game) {
      reply({ success: false, message: 'Room not found' });
      return;
    }

    const clientIp = getClientIp(socket);

    // Check if player is reconnecting by unique playerId or by name of a disconnected seat
    const existingPlayer = game.findPlayerToReconnect(safePlayerId, safeName);
    if (existingPlayer) {
      const previousSocketId = existingPlayer.socketId;
      const result = game.addPlayer(socket.id, safeName, existingPlayer.color, clientIp, safePlayerId);
      if (!result.success) {
        reply(result);
        return;
      }

      // The same seat opened from a new tab/device: detach the old socket from it
      if (previousSocketId && previousSocketId !== socket.id && socketMap.has(previousSocketId)) {
        socketMap.delete(previousSocketId);
        const oldSocket = io.sockets.sockets.get(previousSocketId);
        if (oldSocket) oldSocket.leave(roomId);
      }

      leaveCurrentRoom(roomId);
      socket.join(roomId);
      game.removeSpectator(socket.id);
      socketMap.set(socket.id, { roomId, role: 'player', color: result.color });

      console.log(`🔄 Player reconnected to Room ${roomId} as ${result.color}`);

      reply({
        success: true,
        roomId,
        color: result.color,
        isSpectator: false,
        rejoined: true,
        isHost: !!result.isHost,
        message: `Reconnected as ${existingPlayer.name}`
      });
      broadcastGameState(roomId);
      return;
    }

    if (asSpectator) {
      leaveCurrentRoom(roomId);
      socket.join(roomId);
      game.addSpectator(socket.id, safeName);
      socketMap.set(socket.id, { roomId, role: 'spectator' });
      console.log(`👁️ Spectator joined Room ${roomId}`);

      reply({ success: true, roomId, isSpectator: true, isHost: false });
      broadcastGameState(roomId);
      return;
    }

    if (game.status !== 'WAITING') {
      reply({ success: false, message: 'Game is already in progress! You can join as a Spectator.' });
      return;
    }

    // Try joining as player
    let targetColor = safeColor;
    if (!targetColor) {
      targetColor = COLORS.find(c => !game.players[c] || game.players[c].isBot);
    }

    if (!targetColor) {
      reply({ success: false, message: 'Room is full! All 4 player slots are taken. You can join as a Spectator.' });
      return;
    }

    const result = game.addPlayer(socket.id, safeName, targetColor, clientIp, safePlayerId);
    if (!result.success) {
      reply(result);
      return;
    }

    leaveCurrentRoom(roomId);
    socket.join(roomId);
    // addPlayer may have moved us to another free color if the requested one was taken
    socketMap.set(socket.id, { roomId, role: 'player', color: result.color });
    console.log(`👤 Player joined Room ${roomId} as ${result.color}`);

    reply({
      success: true,
      roomId,
      color: result.color,
      isSpectator: false,
      isHost: !!result.isHost
    });

    broadcastGameState(roomId);
  });

  // Add Bot (Host only, before the game starts)
  handle('add-bot', (payload, reply) => {
    const { roomId: roomIdArg, color } = asObject(payload);
    const roomId = normalizeRoomId(roomIdArg);
    const safeColor = VALID_COLORS.has(color) ? color : null;

    const game = rooms.get(roomId);
    if (!game) return reply({ success: false, message: 'Room not found' });
    if (game.hostSocketId !== socket.id) return reply({ success: false, message: 'Only the host can add bots.' });
    if (game.status !== 'WAITING') return reply({ success: false, message: 'Bots can only be added before the game starts.' });

    const added = safeColor ? game.addBot(safeColor) : false;
    if (added) {
      broadcastGameState(roomId);
      reply({ success: true });
    } else {
      reply({ success: false, message: 'Could not add bot' });
    }
  });

  // Set Bot Count (Host only, before the game starts)
  handle('set-bot-count', (payload, reply) => {
    const { roomId: roomIdArg, botCount } = asObject(payload);
    const roomId = normalizeRoomId(roomIdArg);
    const safeBotCount = Math.max(0, Math.min(3, parseInt(botCount, 10) || 0));

    const game = rooms.get(roomId);
    if (!game) return reply({ success: false, message: 'Room not found' });
    if (game.hostSocketId !== socket.id) return reply({ success: false, message: 'Only the host can change bots.' });
    if (game.status !== 'WAITING') return reply({ success: false, message: 'Bots can only be changed before the game starts.' });

    game.setBotCount(safeBotCount);
    broadcastGameState(roomId);
    reply({ success: true });
  });

  // Start Game (Host only)
  handle('start-game', (payload, reply) => {
    const roomId = normalizeRoomId(asObject(payload).roomId);

    const game = rooms.get(roomId);
    if (!game) return reply({ success: false, message: 'Room not found' });
    if (game.hostSocketId !== socket.id) return reply({ success: false, message: 'Only the host can start the game.' });

    const result = game.startGame();
    if (!result.success) {
      reply(result);
      return;
    }

    console.log(`🚀 Game started in Room ${roomId}`);

    reply({ success: true });
    broadcastGameState(roomId);
  });

  // Roll Dice (acts only in the room this socket is seated in)
  handle('roll-dice', () => {
    const { user, game, roomId } = getMyRoom();
    if (!game || user.role !== 'player') return;

    const result = game.rollDice(user.color);
    io.to(roomId).emit('dice-rolled', { color: user.color, result });
    broadcastGameState(roomId);
  });

  // Move Token
  handle('move-token', (payload) => {
    const tokenId = Number(asObject(payload).tokenId);
    if (!Number.isInteger(tokenId) || tokenId < 0 || tokenId > 3) return;

    const { user, game, roomId } = getMyRoom();
    if (!game || user.role !== 'player') return;

    const result = game.moveToken(user.color, tokenId);
    io.to(roomId).emit('token-moved', result);
    broadcastGameState(roomId);
  });

  // Force Finish Game (Host only)
  handle('force-finish', (payload) => {
    const roomId = normalizeRoomId(asObject(payload).roomId);
    const game = rooms.get(roomId);
    if (!game || game.hostSocketId !== socket.id) return;

    game.forceFinish();
    broadcastGameState(roomId);
  });

  // Host Global Toggle for Room Voice Chat
  handle('toggle-voice-chat', (payload, reply) => {
    const { game, roomId } = getMyRoom();
    if (!game) return reply({ success: false, message: 'Room not found' });
    if (game.hostSocketId !== socket.id) return reply({ success: false, message: 'Only the host can toggle voice chat' });

    game.voiceEnabled = !game.voiceEnabled;
    game.logHistory(game.voiceEnabled ? '🎤 Host turned voice chat ON.' : '🔇 Host turned voice chat OFF.');
    broadcastGameState(roomId);
    reply({ success: true, voiceEnabled: game.voiceEnabled });
  });

  // Chat message
  handle('send-chat', (payload) => {
    const { message } = asObject(payload);
    if (typeof message !== 'string') return;
    // Trim the message and cap its length to prevent payload amplification
    const safeMessage = message.trim().slice(0, MAX_MSG_LEN);
    if (!safeMessage) return;

    const { user, game, roomId } = getMyRoom();
    if (!game) return;

    const sender = getSenderInfo(game, user);
    io.to(roomId).emit('chat-received', {
      sender: sender.color === 'spectator' ? `${sender.name} (Spectator)` : sender.name,
      color: sender.color,
      message: safeMessage,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });
  });

  // Trigger bot turn (from host)
  handle('trigger-bot-turn', (payload) => {
    const roomId = normalizeRoomId(asObject(payload).roomId);
    const game = rooms.get(roomId);
    if (!game || game.hostSocketId !== socket.id) return;

    game.checkAndTriggerBotTurn();
  });

  // Emote reaction
  handle('send-emote', (payload) => {
    const { emote } = asObject(payload);
    if (typeof emote !== 'string') return;
    const safeEmote = emote.trim().slice(0, MAX_EMOTE_LEN);
    if (!safeEmote) return;

    const { user, game, roomId } = getMyRoom();
    if (!game) return;

    const sender = getSenderInfo(game, user);
    io.to(roomId).emit('emote-received', {
      senderName: sender.name,
      color: sender.color,
      emote: safeEmote
    });
  });

  // Targeted Emote
  handle('send-targeted-emote', (payload) => {
    const { receiverColor, emote } = asObject(payload);
    if (typeof emote !== 'string') return;
    const safeEmote = emote.trim().slice(0, MAX_EMOTE_LEN);
    // SECURITY: receiverColor must be one of the four known game colors
    if (!VALID_COLORS.has(receiverColor) || !safeEmote) return;

    const { user, game, roomId } = getMyRoom();
    if (!game) return;

    const sender = getSenderInfo(game, user);
    io.to(roomId).emit('targeted-emote-received', {
      senderName: sender.name,
      senderColor: sender.color,
      receiverColor,
      emote: safeEmote
    });
  });

  // ==========================================
  // Spectator-Only Santa Popping Mini-Game (15s rounds)
  // ==========================================
  const emitToSpectators = (roomId, event, data) => {
    const game = rooms.get(roomId);
    if (!game) return;
    for (const sid of game.spectators.keys()) {
      io.to(sid).emit(event, data);
    }
  };

  const buildSantaLeaderboard = (santa) => {
    return Array.from(santa.scores.values())
      .sort((a, b) => b.score - a.score);
  };

  handle('santa-game-start', () => {
    const { user, game, roomId } = getMyRoom();
    if (!game || !user || user.role !== 'spectator') return;

    const existing = santaGames.get(roomId);
    if (existing && existing.active) return;

    const DURATION_MS = 15000;
    const endsAt = Date.now() + DURATION_MS;
    const scores = new Map();

    // Seed all current spectators with 0 points
    for (const [sid, spec] of game.spectators.entries()) {
      scores.set(sid, { name: spec.name || 'Spectator', score: 0 });
    }

    const santa = { active: true, endsAt, scores, timer: null };
    santaGames.set(roomId, santa);

    emitToSpectators(roomId, 'santa-game-started', {
      endsAt,
      durationMs: DURATION_MS,
      leaderboard: buildSantaLeaderboard(santa)
    });

    santa.timer = setTimeout(() => {
      const current = santaGames.get(roomId);
      if (!current || current !== santa) return;
      current.active = false;
      current.timer = null;

      const leaderboard = buildSantaLeaderboard(current);
      const top = leaderboard[0] && leaderboard[0].score > 0 ? leaderboard[0] : null;
      emitToSpectators(roomId, 'santa-game-ended', {
        winnerName: top ? top.name : null,
        winnerScore: top ? top.score : 0,
        leaderboard
      });
    }, DURATION_MS);
  });

  handle('santa-pop-hit', () => {
    const { user, game, roomId } = getMyRoom();
    if (!game || !user || user.role !== 'spectator') return;

    const santa = santaGames.get(roomId);
    if (!santa || !santa.active || Date.now() > santa.endsAt) return;

    const spec = game.spectators.get(socket.id);
    const name = (spec && spec.name) || 'Spectator';
    const entry = santa.scores.get(socket.id) || { name, score: 0 };
    entry.name = name;
    entry.score += 1;
    santa.scores.set(socket.id, entry);

    emitToSpectators(roomId, 'santa-score-update', {
      leaderboard: buildSantaLeaderboard(santa)
    });
  });

  handle('santa-bomb-hit', () => {
    const { user, game, roomId } = getMyRoom();
    if (!game || !user || user.role !== 'spectator') return;

    const santa = santaGames.get(roomId);
    if (!santa || !santa.active || Date.now() > santa.endsAt) return;

    const spec = game.spectators.get(socket.id);
    const name = (spec && spec.name) || 'Spectator';
    const entry = santa.scores.get(socket.id) || { name, score: 0 };
    entry.name = name;
    entry.score = Math.max(0, entry.score - 2);
    santa.scores.set(socket.id, entry);

    emitToSpectators(roomId, 'santa-score-update', {
      leaderboard: buildSantaLeaderboard(santa)
    });
  });

  // ==========================================
  // WebRTC Signaling for Voice Chat
  // Signals are only relayed between sockets that are members of the same game room.
  // ==========================================

  const isInMyRoom = (targetSocketId) => {
    const me = socketMap.get(socket.id);
    const target = typeof targetSocketId === 'string' ? socketMap.get(targetSocketId) : null;
    return !!me && !!target && target.roomId === me.roomId && targetSocketId !== socket.id;
  };

  handle('webrtc-join', () => {
    const { game, roomId } = getMyRoom();
    if (!roomId || !game || !game.voiceEnabled) return;
    socket.to(roomId).emit('webrtc-join', { socketId: socket.id });
  });

  handle('webrtc-offer', (payload) => {
    const { targetSocketId, offer } = asObject(payload);
    if (!isInMyRoom(targetSocketId)) return;
    io.to(targetSocketId).emit('webrtc-offer', { socketId: socket.id, offer });
  });

  handle('webrtc-answer', (payload) => {
    const { targetSocketId, answer } = asObject(payload);
    if (!isInMyRoom(targetSocketId)) return;
    io.to(targetSocketId).emit('webrtc-answer', { socketId: socket.id, answer });
  });

  handle('webrtc-ice-candidate', (payload) => {
    const { targetSocketId, candidate } = asObject(payload);
    if (!isInMyRoom(targetSocketId)) return;
    io.to(targetSocketId).emit('webrtc-ice-candidate', { socketId: socket.id, candidate });
  });

  handle('webrtc-leave', () => {
    const { roomId } = getMyRoom();
    if (!roomId) return;
    socket.to(roomId).emit('webrtc-leave', { socketId: socket.id });
  });

  // Disconnect handler
  socket.on('disconnect', () => {
    const user = socketMap.get(socket.id);
    if (!user) return;
    const { roomId } = user;

    // Notify room for WebRTC cleanup
    socket.to(roomId).emit('webrtc-leave', { socketId: socket.id });
    socketMap.delete(socket.id);

    const game = rooms.get(roomId);
    if (game) {
      game.removePlayer(socket.id);
      game.removeSpectator(socket.id);
      broadcastGameState(roomId);
      scheduleEmptyRoomCleanup(roomId);
    }
  });
});

function startServer(portToTry) {
  server.listen(portToTry, '0.0.0.0', () => {
    currentPort = portToTry;
    const lanUrl = `http://${LAN_IP}:${portToTry}`;
    console.log('=====================================================');
    console.log(`🎲 LAN LUDO MULTIPLAYER SERVER IS LIVE!`);
    console.log(`📍 Local PC Access: http://localhost:${portToTry}`);
    console.log(`🌐 LAN Network URL: ${lanUrl}`);
    console.log(`📱 Share this URL with other devices on your Wi-Fi/LAN!`);
    console.log('=====================================================');
  }).on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.warn(`⚠️ Port ${portToTry} is in use. Trying port ${portToTry + 1}...`);
      startServer(portToTry + 1);
    } else {
      console.error('Server error:', err);
    }
  });
}

startServer(DEFAULT_PORT);
