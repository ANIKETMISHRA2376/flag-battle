export default function RoundCounter({ currentRound, totalRounds, aliveCount, modeName }) {
  const displayCount = String(aliveCount).padStart(2, '0');
  const fontSize = displayCount.length > 2 ? '32px' : '40px';

  return (
    <div
      className="relative overflow-hidden flex flex-col items-center bg-gradient-to-b from-white/70 to-white/30 backdrop-blur-md border border-white/60 rounded-2xl"
      style={{
        boxShadow:
          'inset 0px 2px 3px rgba(255,255,255,1), inset 0px -2px 4px rgba(0,0,0,0.2), 0 10px 15px rgba(0,0,0,0.1)',
        padding: '6px 12px 10px',
        minWidth: '28%',
        maxWidth: '40%',
      }}
    >
      {/* Round label */}
      <div
        className="text-sm font-bold tracking-wide text-slate-800"
        style={{
          fontFamily: 'Inter, sans-serif',
          fontSize: '10px',
          letterSpacing: '0.1em',
          marginBottom: '2px',
        }}
      >
        ROUND: {currentRound}/{totalRounds}
      </div>

      {/* Mode name */}
      {modeName && (
        <div
          style={{
            fontFamily: 'Orbitron, sans-serif',
            fontSize: '8px',
            fontWeight: 600,
            color: '#475569',
            letterSpacing: '0.08em',
            marginBottom: '4px',
            textTransform: 'uppercase',
          }}
        >
          {modeName}
        </div>
      )}

      {/* Dark LCD screen — recessed into the metallic panel */}
      <div
        className="bg-gradient-to-b from-gray-900 to-slate-800 border border-gray-950 rounded-xl"
        style={{
          boxShadow:
            'inset 0px 6px 12px rgba(0,0,0,0.8), 0px 1px 1px rgba(255,255,255,0.4)',
          padding: '8px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minWidth: '90px',
        }}
      >
        <span
          style={{
            fontFamily: 'Orbitron, monospace',
            fontSize: fontSize,
            fontWeight: 900,
            color: '#ffffff',
            textShadow:
              '0 0 10px rgba(0,220,255,0.8), 0 0 20px rgba(0,180,255,0.5), 0 0 40px rgba(0,140,255,0.3)',
            lineHeight: 1,
            letterSpacing: '0.05em',
          }}
        >
          {displayCount}
        </span>
      </div>
    </div>
  );
}
