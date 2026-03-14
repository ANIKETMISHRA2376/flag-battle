import { getFlagImageUrlHD } from '../flags';
import FLAGS from '../flags';

export default function WinnerPopup({ winnerCode, currentRound, countdown }) {
  const flag = FLAGS.find((f) => f.code === winnerCode);
  const name = flag ? flag.name : winnerCode;

  return (
    <div
      className="absolute inset-0 z-50 flex items-center justify-center animate-fade-in"
      style={{
        background: 'rgba(0, 0, 0, 0.6)',
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
      }}
    >
      {/* The card */}
      <div
        className="animate-pop-in flex flex-col items-center"
        style={{
          background: 'linear-gradient(160deg, #2a3448, #1e293b, #334155)',
          border: '2px solid #a0aec0',
          borderRadius: '16px',
          boxShadow:
            '0 0 40px rgba(0,0,0,0.5), 0 0 80px rgba(100,180,255,0.08), inset 0 1px 0 rgba(255,255,255,0.1), inset 0 -1px 2px rgba(0,0,0,0.3)',
          padding: '28px 36px 22px',
          minWidth: '260px',
          maxWidth: '340px',
        }}
      >
        {/* WINNER header */}
        <div
          className="animate-pulse-glow"
          style={{
            fontFamily: 'Orbitron, sans-serif',
            fontSize: '28px',
            fontWeight: 900,
            letterSpacing: '0.15em',
            color: '#ffd700',
            marginBottom: '16px',
            textAlign: 'center',
          }}
        >
          ★ WINNER! ★
        </div>

        {/* Large flag */}
        <div
          style={{
            width: '120px',
            height: '80px',
            borderRadius: '8px',
            overflow: 'hidden',
            boxShadow:
              '0 4px 20px rgba(0,0,0,0.4), 0 0 30px rgba(100,200,255,0.15)',
            border: '2px solid rgba(255,255,255,0.15)',
            marginBottom: '14px',
          }}
        >
          <img
            src={getFlagImageUrlHD(winnerCode)}
            alt={winnerCode}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              display: 'block',
            }}
          />
        </div>

        {/* Country code + name */}
        <div
          style={{
            fontFamily: 'Inter, sans-serif',
            fontSize: '22px',
            fontWeight: 700,
            color: '#f1f5f9',
            textAlign: 'center',
            letterSpacing: '0.05em',
          }}
        >
          {winnerCode}
        </div>
        <div
          style={{
            fontFamily: 'Inter, sans-serif',
            fontSize: '13px',
            fontWeight: 500,
            color: '#94a3b8',
            marginTop: '2px',
            marginBottom: '14px',
            textAlign: 'center',
          }}
        >
          {name}
        </div>

        {/* Round win text */}
        <div
          style={{
            fontFamily: 'Orbitron, sans-serif',
            fontSize: '14px',
            fontWeight: 600,
            color: '#7dd3fc',
            textAlign: 'center',
            marginBottom: '18px',
            letterSpacing: '0.08em',
          }}
        >
          Wins Round {currentRound}!
        </div>

        {/* Divider */}
        <div
          style={{
            width: '80%',
            height: '1px',
            background: 'linear-gradient(90deg, transparent, rgba(148,163,184,0.4), transparent)',
            marginBottom: '14px',
          }}
        />

        {/* Countdown */}
        <div
          style={{
            fontFamily: 'Inter, sans-serif',
            fontSize: '12px',
            fontWeight: 500,
            color: '#64748b',
            textAlign: 'center',
          }}
        >
          Next round in{' '}
          <span
            style={{
              fontFamily: 'Orbitron, monospace',
              fontSize: '14px',
              fontWeight: 700,
              color: '#e2e8f0',
            }}
          >
            {countdown}
          </span>
          ...
        </div>
      </div>
    </div>
  );
}
