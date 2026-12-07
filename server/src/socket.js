import { verify, isAdminClaims } from './auth.js';
import { RoomError } from './auction/engine.js';

// Real-time layer. Every socket must present a valid login token. Team managers can
// only act for their own team; auction controls are accepted only from the admin.
export function attachSockets(io, manager) {
  const connections = new Map(); // `${code}:${userId}` -> open socket count

  io.use((socket, next) => {
    const claims = verify(socket.handshake.auth?.token);
    if (!claims) return next(new Error('unauthorized'));
    socket.data.user = claims;
    socket.data.isAdmin = isAdminClaims(claims);
    next();
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;
    const handle = (fn) => async (payload = {}, ack = () => {}) => {
      if (typeof ack !== 'function') ack = () => {};
      try {
        const result = await fn(payload);
        ack({ ok: true, ...(result || {}) });
      } catch (e) {
        if (!(e instanceof RoomError)) console.error('[socket]', e);
        ack({ ok: false, error: e instanceof RoomError ? e.message : 'Something went wrong on the server.' });
      }
    };
    const currentRoom = async () => {
      const room = socket.data.roomCode && (await manager.get(socket.data.roomCode));
      if (!room) throw new RoomError('Join a room first.');
      return room;
    };
    const adminRoom = async () => {
      if (!socket.data.isAdmin) throw new RoomError('Only the admin can do that.');
      return currentRoom();
    };

    socket.on('time:sync', (payload, ack) => typeof ack === 'function' && ack({ serverTime: Date.now() }));

    socket.on(
      'room:join',
      handle(async ({ code }) => {
        const room = await manager.get(code);
        if (!room) throw new RoomError('No room with that code. Check the code and try again.');
        if (socket.data.roomCode && socket.data.roomCode !== room.code) leave();
        socket.data.roomCode = room.code;
        socket.join(`room:${room.code}`);
        if (!socket.data.isAdmin) {
          if (room.s.status === 'completed' && !room.s.participants[user.sub]) throw new RoomError('This auction has already finished.');
          const key = `${room.code}:${user.sub}`;
          connections.set(key, (connections.get(key) || 0) + 1);
          room.join(user);
          room.setOnline(user.sub, true);
        }
        return { state: room.publicState(), you: { id: user.sub, admin: socket.data.isAdmin } };
      }),
    );

    socket.on('team:select', handle(async ({ team }) => (await currentRoom()).selectTeam(user.sub, team)));
    socket.on('team:release', handle(async () => (await currentRoom()).releaseTeam(user.sub)));
    socket.on(
      'bid',
      handle(async ({ amount }) => {
        if (socket.data.isAdmin) throw new RoomError('The admin runs the auction and cannot bid.');
        const room = await currentRoom();
        return { amount: room.bid(user.sub, amount) };
      }),
    );
    socket.on(
      'chat',
      handle(async ({ text }) => {
        const now = Date.now();
        if (now - (socket.data.lastChat || 0) < 700) throw new RoomError('You are sending messages too fast.');
        socket.data.lastChat = now;
        (await currentRoom()).chat(user.sub, text, socket.data.isAdmin);
      }),
    );

    const ADMIN_ACTIONS = {
      config: (room, p) => room.updateConfig(p.config || {}),
      start: (room) => room.start(),
      startSet: (room, p) => room.startSet(p.setId),
      endSet: (room) => room.endSet(),
      present: (room, p) => room.presentPlayer(p.playerId),
      sell: (room) => room.sell(),
      unsold: (room) => room.markUnsold(),
      skip: (room) => room.skip(),
      pause: (room) => room.pause(),
      resume: (room) => room.resume(),
      finalRound: (room) => room.startFinalRound(),
      complete: (room) => room.complete(),
    };
    socket.on(
      'admin:action',
      handle(async (p) => {
        const room = await adminRoom();
        const fn = ADMIN_ACTIONS[p.type];
        if (!fn) throw new RoomError('Unknown action.');
        await fn(room, p);
      }),
    );

    function leave() {
      const code = socket.data.roomCode;
      if (!code) return;
      socket.leave(`room:${code}`);
      if (!socket.data.isAdmin) {
        const key = `${code}:${user.sub}`;
        const n = (connections.get(key) || 1) - 1;
        if (n <= 0) {
          connections.delete(key);
          manager.get(code).then((room) => room?.setOnline(user.sub, false));
        } else connections.set(key, n);
      }
      socket.data.roomCode = null;
    }
    socket.on('room:leave', handle(async () => leave()));
    socket.on('disconnect', leave);
  });
}
