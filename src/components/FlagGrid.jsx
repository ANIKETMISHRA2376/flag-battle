import FLAGS, { getFlagImageUrl } from '../flags';

function FlagTile({ code, isOut }) {
  return (
    <div
      className="relative"
      style={{
        width: '28px',
        height: '19px',
        borderRadius: '2px',
        overflow: 'hidden',
        boxShadow: isOut
          ? 'none'
          : '0 1px 3px rgba(0,0,0,0.25), 0 0 1px rgba(0,0,0,0.15)',
        opacity: isOut ? 0.3 : 1,
        transition: 'opacity 0.3s ease, filter 0.3s ease',
      }}
    >
      <img
        src={getFlagImageUrl(code)}
        alt={code}
        loading="lazy"
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          display: 'block',
          filter: isOut ? 'saturate(0.2) brightness(0.7)' : 'none',
        }}
      />
      {isOut && (
        <div
          className="absolute inset-0"
          style={{ background: 'rgba(100, 120, 150, 0.45)' }}
        />
      )}
    </div>
  );
}

function FlagSet({ setIndex, eliminated }) {
  return (
    <div className="flag-carousel-set">
      {FLAGS.map((flag) => (
        <FlagTile
          key={`${flag.code}-${setIndex}`}
          code={flag.code}
          isOut={eliminated.has(flag.code)}
        />
      ))}
    </div>
  );
}

export default function FlagGrid({ eliminated }) {
  return (
    <div className="flag-carousel-viewport w-full">
      <div className="flag-carousel-track" style={{ willChange: 'transform' }}>
        <FlagSet setIndex={0} eliminated={eliminated} />
        <FlagSet setIndex={1} eliminated={eliminated} />
      </div>
    </div>
  );
}
