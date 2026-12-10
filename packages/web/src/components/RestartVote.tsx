import { useEffect, useState } from 'react';
import type { RoomState } from '@crazy/engine';
import { send } from '../net';

/**
 * A slim bar under the top bar while a restart vote is going.
 * Never covers the table or your hand; everyone still playing must agree.
 */
export function RestartVote({ room, nameOf }: { room: RoomState; nameOf: (id: string) => string }) {
  const vote = room.restartVote;
  const [deadline, setDeadline] = useState(0);
  const [left, setLeft] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (vote) setDeadline(Date.now() + vote.endsInMs);
    // Only reset the clock when a new vote starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vote?.by, !!vote]);

  useEffect(() => {
    if (!vote) return;
    const tick = () => setLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [deadline, !!vote]);

  if (!vote) return null;
  const me = room.youId;
  const canVote = vote.needed.includes(me);
  const voted = vote.yes.includes(me);
  const waitingFor = vote.needed.filter((id) => !vote.yes.includes(id)).map((id) => nameOf(id).split(' ')[0]);
  const who = vote.by === me ? 'You' : nameOf(vote.by).split(' ')[0];

  const answer = async (agree: boolean) => {
    setBusy(true);
    await send('room:restartVote', { agree });
    setBusy(false);
  };

  return (
    <div className="vote-bar" role="alertdialog" aria-label="Restart vote">
      <div className="vote-text">
        <strong>
          {who} want{vote.by === me ? '' : 's'} to restart
        </strong>
        <span>
          {vote.yes.length}/{vote.needed.length} agree{left ? ` · ${left}s` : ''}
          {voted && waitingFor.length > 0 && ` · waiting for ${waitingFor.join(', ')}`}
        </span>
      </div>
      {canVote && !voted ? (
        <div className="vote-actions">
          <button className="mini-btn gold" disabled={busy} onClick={() => answer(true)}>
            Agree
          </button>
          <button className="mini-btn" disabled={busy} onClick={() => answer(false)}>
            No
          </button>
        </div>
      ) : vote.by === me ? (
        <button className="mini-btn" disabled={busy} onClick={() => answer(false)}>
          Cancel
        </button>
      ) : null}
    </div>
  );
}
