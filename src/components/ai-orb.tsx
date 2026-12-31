type AiOrbProps = {
  className?: string;
};

export function AiOrb({ className = "" }: AiOrbProps) {
  return (
    <div className={`omnia-orb ${className}`} role="img" aria-label="OMNIA AI orb">
      <span className="omnia-orb__core" />
      <span className="omnia-orb__reflection" />
    </div>
  );
}
