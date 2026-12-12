import { PERSONAS } from '../config/themes';
import type { PersonaMode } from '../types/jarvis';

interface PersonaBarProps {
  persona: PersonaMode;
  onSelect: (persona: PersonaMode) => void;
}

export function PersonaBar({ persona, onSelect }: PersonaBarProps) {
  return (
    <nav className="liquid-glass persona-bar" aria-label="Persona Mode">
      {PERSONAS.map((spec) => {
        const active = spec.id === persona;
        return (
          <button
            key={spec.id}
            type="button"
            className={`persona-pill${active ? ' active' : ''}`}
            onClick={() => onSelect(spec.id)}
            title={spec.subtitle}
          >
            {spec.shortLabel}
          </button>
        );
      })}
    </nav>
  );
}
