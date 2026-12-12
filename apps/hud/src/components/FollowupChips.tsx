interface FollowupChipsProps {
  followups: string[];
  disabled?: boolean;
  onSelect: (prompt: string) => void;
}

export function FollowupChips({ followups, disabled, onSelect }: FollowupChipsProps) {
  if (!followups.length) return null;

  return (
    <div className="followups-bar" aria-label="Suggested Follow-ups">
      {followups.slice(0, 3).map((item, idx) => (
        <button
          key={`${idx}_${item}`}
          type="button"
          className="followup-chip"
          disabled={disabled}
          onClick={() => onSelect(item)}
        >
          ✦ {item}
        </button>
      ))}
    </div>
  );
}
