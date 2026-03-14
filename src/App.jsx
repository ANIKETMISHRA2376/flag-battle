import { useState, useCallback, useRef, useEffect } from 'react';
import { Howl, Howler } from 'howler';
import Arena, { MODE_LABELS } from './components/Arena';
import WinnersBoard from './components/WinnersBoard';
import RoundCounter from './components/RoundCounter';
import FlagGrid from './components/FlagGrid';
import WinnerPopup from './components/WinnerPopup';
import FLAGS from './flags';
import { playWin, toggleMute, isMuted } from './audio';

const TOTAL_ROUNDS = 100;
const TOTAL_FLAGS = FLAGS.length;
const POPUP_SECONDS = 5;

export default function App() {
  const [currentRound, setCurrentRound] = useState(1);
  const [aliveCount, setAliveCount] = useState(TOTAL_FLAGS);
  const [winners, setWinners] = useState({});
  const [eliminated, setEliminated] = useState(() => new Set());
  const [roundKey, setRoundKey] = useState(0);

  // Game phase state
  const [gameState, setGameState] = useState('PLAYING'); // 'PLAYING' | 'ROUND_OVER'
  const [roundWinner, setRoundWinner] = useState(null);
  const [countdown, setCountdown] = useState(POPUP_SECONDS);

  const [isPaused, setIsPaused] = useState(false);
  const [arenaMode, setArenaMode] = useState('ring');

  const roundActiveRef = useRef(true);
  const countdownRef = useRef(null);
  const restartRef = useRef(null);
  const announcerRef = useRef(null);
  const [muted, setMuted] = useState(false);
  const wasMutedBeforePause = useRef(false);
  const arenaRef = useRef(null);
  const respawnQueueRef = useRef([]); // queue codes that can't respawn yet

  // ── Process queued respawns every 500ms ──
  useEffect(() => {
    const interval = setInterval(() => {
      if (!arenaRef.current || respawnQueueRef.current.length === 0) return;
      const remaining = [];
      for (const { code, attempts } of respawnQueueRef.current) {
        if (attempts > 20) continue; // drop after 10s (20 × 500ms)
        const ok = arenaRef.current.respawnFlag(code);
        if (ok) {
          setEliminated((prev) => {
            const next = new Set(prev);
            next.delete(code);
            return next;
          });
          console.log(`[Q] Queued respawn succeeded: ${code}`);
        } else {
          remaining.push({ code, attempts: attempts + 1 });
        }
      }
      respawnQueueRef.current = remaining;
    }, 500);
    return () => clearInterval(interval);
  }, []);

  // ── WebSocket connection to server.js ──
  useEffect(() => {
    let ws = null;
    let reconnectTimer = null;

    function connect() {
      ws = new WebSocket('ws://localhost:8766');
      ws.onopen = () => console.log('[WS] Connected to chat bridge');
      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'RESPAWN' && data.code) {
            handleRespawn(data.code);
          }
        } catch (e) { /* ignore bad messages */ }
      };
      ws.onclose = () => {
        console.log('[WS] Disconnected, reconnecting in 3s...');
        reconnectTimer = setTimeout(connect, 3000);
      };
      ws.onerror = () => ws.close();
    }

    connect();
    return () => {
      clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, []);

  const handleModeChange = useCallback((mode) => {
    setArenaMode(mode);
  }, []);

  const handleRespawn = useCallback((code) => {
    if (!arenaRef.current) {
      respawnQueueRef.current.push({ code, attempts: 0 });
      return;
    }
    const respawned = arenaRef.current.respawnFlag(code);
    if (respawned) {
      // Remove from eliminated set so the grid tile lights up
      setEliminated((prev) => {
        const next = new Set(prev);
        next.delete(code);
        return next;
      });
      console.log(`[SPAWN] ${code} respawned instantly`);
    } else {
      // Queue it — flag might not be eliminated yet or round is over
      respawnQueueRef.current.push({ code, attempts: 0 });
      console.log(`[SPAWN] ${code} queued (not ready yet)`);
    }
  }, []);

  const handleAliveCount = useCallback((count) => {
    setAliveCount(count);
  }, []);

  const handleEliminate = useCallback((code) => {
    setEliminated((prev) => {
      const next = new Set(prev);
      next.add(code);
      return next;
    });
  }, []);

  const handleRoundWinner = useCallback((winnerCode) => {
    if (!roundActiveRef.current) return;
    roundActiveRef.current = false;

    // Update scoreboard immediately (persists across rounds)
    if (winnerCode) {
      setWinners((prev) => ({
        ...prev,
        [winnerCode]: (prev[winnerCode] || 0) + 1,
      }));
    }

    // Transition to ROUND_OVER phase
    setRoundWinner(winnerCode);
    setCountdown(POPUP_SECONDS);
    setGameState('ROUND_OVER');
    playWin();
  }, []);

  // Auto-restart countdown when entering ROUND_OVER
  useEffect(() => {
    if (gameState !== 'ROUND_OVER') return;

    // Stop any previous announcer immediately
    if (announcerRef.current) {
      announcerRef.current.stop();
      announcerRef.current.unload();
      announcerRef.current = null;
    }

    // Play country announcer if file exists
    if (roundWinner) {
      const audioPath = `/sounds/announcers/${roundWinner}.mp3`;
      const announcer = new Howl({
        src: [audioPath],
        format: ['mp3'],
        volume: 1.0,
        onloaderror: (_id, err) => {
          console.warn(`Announcer missing for ${roundWinner}: ${audioPath}`, err);
        },
        onplayerror: (_id, err) => {
          console.warn(`Announcer play error for ${roundWinner}`, err);
        },
      });
      announcerRef.current = announcer;
      announcer.play();
    }

    let remaining = POPUP_SECONDS;

    // Tick countdown every second
    countdownRef.current = setInterval(() => {
      remaining -= 1;
      setCountdown(remaining);
      if (remaining <= 0) {
        clearInterval(countdownRef.current);
      }
    }, 1000);

    // After full duration, restart round or reset entire game
    restartRef.current = setTimeout(() => {
      setCurrentRound((prev) => {
        if (prev >= TOTAL_ROUNDS) {
          // Full game reset — new 100-round cycle
          setWinners({});
          setAliveCount(TOTAL_FLAGS);
          setEliminated(new Set());
          setRoundWinner(null);
          setGameState('PLAYING');
          setRoundKey((k) => k + 1);
          roundActiveRef.current = true;
          return 1;
        }
        setAliveCount(TOTAL_FLAGS);
        setEliminated(new Set());
        setRoundWinner(null);
        setGameState('PLAYING');
        setRoundKey((k) => k + 1);
        roundActiveRef.current = true;
        return prev + 1;
      });
    }, POPUP_SECONDS * 1000);

    return () => {
      clearInterval(countdownRef.current);
      clearTimeout(restartRef.current);
      // Stop announcer if round resets early
      if (announcerRef.current) {
        announcerRef.current.stop();
        announcerRef.current.unload();
        announcerRef.current = null;
      }
    };
  }, [gameState, roundWinner]);

  return (
    <div
      className="w-full h-full"
      style={{ background: '#0a0a0f' }}
    >
      {/* 9:16 vertical container — fills window responsively */}
      <div
        className="relative flex flex-col overflow-hidden w-full h-full"
        style={{
          background:
            'linear-gradient(170deg, #b8dff0 0%, #8ec8e0 25%, #9ed0e8 50%, #a8d8ea 75%, #b8dff0 100%)',
        }}
      >
        {/* Geometric watermark pattern */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            opacity: 0.05,
            backgroundImage: `
              linear-gradient(45deg, transparent 42%, rgba(255,255,255,0.6) 42%, rgba(255,255,255,0.6) 43%, transparent 43%),
              linear-gradient(-45deg, transparent 42%, rgba(255,255,255,0.6) 42%, rgba(255,255,255,0.6) 43%, transparent 43%),
              linear-gradient(135deg, transparent 42%, rgba(255,255,255,0.6) 42%, rgba(255,255,255,0.6) 43%, transparent 43%),
              linear-gradient(-135deg, transparent 42%, rgba(255,255,255,0.6) 42%, rgba(255,255,255,0.6) 43%, transparent 43%)
            `,
            backgroundSize: '50px 50px',
          }}
        />

        {/* Top: Winners + Counter */}
        <div
          className="relative z-10 flex items-start justify-between w-[92%] mx-auto pt-3"
          style={{ gap: '8px' }}
        >
          <WinnersBoard winners={winners} />
          <RoundCounter
            currentRound={currentRound}
            totalRounds={TOTAL_ROUNDS}
            aliveCount={aliveCount}
            modeName={MODE_LABELS[arenaMode] || arenaMode}
          />
        </div>

        {/* Center: Arena */}
        <div className="relative z-10 flex-1 flex items-center justify-center w-[96%] mx-auto">
          <Arena
            ref={arenaRef}
            key={roundKey}
            roundKey={roundKey}
            isPaused={isPaused}
            onAliveCount={handleAliveCount}
            onRoundWinner={handleRoundWinner}
            onEliminate={handleEliminate}
            onModeChange={handleModeChange}
          />
        </div>

        {/* Bottom: Flag grid (auto-scrolling carousel) */}
        <div
          className="relative z-10 w-[96%] mx-auto pb-2"
          style={{ maxHeight: '28%', overflow: 'hidden' }}
        >
          <FlagGrid eliminated={eliminated} />
        </div>

        {/* Winner popup overlay */}
        {gameState === 'ROUND_OVER' && roundWinner && (
          <WinnerPopup
            winnerCode={roundWinner}
            currentRound={currentRound}
            countdown={countdown}
          />
        )}

        {/* 4-pointed sparkle bottom-right */}
        <div
          className="absolute z-20 pointer-events-none"
          style={{ bottom: '10px', right: '10px' }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            <path
              d="M12 0L13.5 10.5L24 12L13.5 13.5L12 24L10.5 13.5L0 12L10.5 10.5L12 0Z"
              fill="white"
              opacity="0.45"
            />
          </svg>
        </div>

        {/* Pause / Resume floating button */}
        <button
          onClick={() => {
            setIsPaused((prev) => {
              const next = !prev;
              if (next) {
                // Pausing — mute audio
                wasMutedBeforePause.current = Howler._muted;
                Howler.mute(true);
              } else {
                // Resuming — restore previous mute state
                Howler.mute(wasMutedBeforePause.current);
              }
              return next;
            });
          }}
          className="absolute z-30 flex items-center justify-center rounded-full bg-white/30 backdrop-blur-sm border border-white/50 hover:bg-white/50 transition-colors"
          style={{ bottom: '12px', left: '52px', width: '36px', height: '36px' }}
          aria-label={isPaused ? 'Resume' : 'Pause'}
        >
          {isPaused ? (
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="#334155">
              <polygon points="5 3 19 12 5 21 5 3" />
            </svg>
          ) : (
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="#334155">
              <rect x="6" y="4" width="4" height="16" />
              <rect x="14" y="4" width="4" height="16" />
            </svg>
          )}
        </button>

        {/* Mute / Unmute floating button */}
        <button
          onClick={() => setMuted(toggleMute())}
          className="absolute z-30 flex items-center justify-center rounded-full bg-white/30 backdrop-blur-sm border border-white/50 hover:bg-white/50 transition-colors"
          style={{ bottom: '12px', left: '12px', width: '36px', height: '36px' }}
          aria-label={muted ? 'Unmute' : 'Mute'}
        >
          {muted ? (
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#334155" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              <line x1="23" y1="9" x2="17" y2="15" />
              <line x1="17" y1="9" x2="23" y2="15" />
            </svg>
          ) : (
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#334155" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
            </svg>
          )}
        </button>
      </div>
    </div>
  );
}
