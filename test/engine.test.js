const { LudoEngine, COLORS } = require('../lib/ludo-engine.js');
const assert = require('assert');

console.log('Testing Ludo Engine...');

const engine = new LudoEngine('test-room');

// Test 1: Add players & bots
assert.strictEqual(engine.addPlayer('socket1', 'Alice', 'red').success, true);
assert.strictEqual(engine.addBot('green'), true);
assert.strictEqual(engine.addBot('yellow'), true);
assert.strictEqual(engine.addBot('blue'), true);

assert.strictEqual(engine.players.red.name, 'Alice');
assert.strictEqual(engine.players.green.isBot, true);

// Test 2: Start game
engine.startGame();
assert.strictEqual(engine.status, 'PLAYING');
assert.strictEqual(engine.getCurrentTurnColor(), 'red');

// Test 3: Rolling without 6 when all tokens in base gives no movable tokens
engine.lastDiceValue = 4;
engine.hasRolled = true;
const movables = engine.getMovableTokens('red', 4);
assert.strictEqual(movables.length, 0);

// Test 4: Rolling 6 with tokens in base allows opening token 0
const movables6 = engine.getMovableTokens('red', 6);
assert.deepStrictEqual(movables6, [0, 1, 2, 3]);

// Test 5: Move token 0 out of base
engine.lastDiceValue = 6;
engine.hasRolled = true;
engine.movableTokens = [0, 1, 2, 3];
const moveRes = engine.moveToken('red', 0);
assert.strictEqual(moveRes.success, true);
assert.strictEqual(engine.tokens.red[0].step, 0);

// Test 6: Absolute position check
const absPos = engine.getAbsolutePosition('red', 0);
assert.strictEqual(absPos.type, 'MAIN');
assert.strictEqual(absPos.mainIndex, 0);
assert.strictEqual(absPos.isSafe, true);

// Test 7: Green absolute position at step 0
const greenAbs = engine.getAbsolutePosition('green', 0);
assert.strictEqual(greenAbs.mainIndex, 13);
assert.strictEqual(greenAbs.isSafe, true);

// Test 8: Game cannot be started twice
assert.strictEqual(engine.startGame().success, false);

// Test 9: Broadcast state never leaks reconnect credentials or IP addresses
const publicState = engine.getState();
assert.strictEqual(publicState.players.red.playerId, undefined);
assert.strictEqual(publicState.players.red.ipAddress, undefined);
assert.ok(engine.players.red.playerId, 'internal playerId must be kept');
engine.destroy();

// Test 10: Starting needs at least 2 participants
const solo = new LudoEngine('solo', { botCount: 0 });
solo.addPlayer('s1', 'Solo', 'red', null, 'pid_solo');
assert.strictEqual(solo.startGame().success, false);
assert.strictEqual(solo.status, 'WAITING');

// Test 11: Bots added manually by the host survive game start
assert.strictEqual(solo.addBot('blue'), true);
assert.strictEqual(solo.startGame().success, true);
assert.deepStrictEqual(solo.activeColors, ['red', 'blue']);
assert.strictEqual(solo.players.blue.isBot, true);
solo.destroy();

// Test 12: A name alone cannot take over a connected player's seat, only a disconnected one
const room = new LudoEngine('room', { botCount: 0 });
room.addPlayer('a1', 'Alice', 'red', null, 'pid_alice');
assert.strictEqual(room.findPlayerToReconnect('pid_intruder', 'alice'), null);
const intruder = room.addPlayer('x1', 'Alice', 'green', null, 'pid_intruder');
assert.strictEqual(intruder.success, false);
assert.strictEqual(room.players.red.socketId, 'a1');

room.removePlayer('a1');
const back = room.addPlayer('a2', 'Alice', 'red', null, 'pid_alice');
assert.strictEqual(back.success, true);
assert.strictEqual(back.rejoined, true);
assert.strictEqual(room.players.red.socketId, 'a2');
room.destroy();

console.log('✅ All Ludo Engine tests passed!');
