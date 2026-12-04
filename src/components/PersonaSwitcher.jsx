import React from 'react';
import { PERSONA_ORDER, PERSONA_CONFIGS } from '../config/personaEngine';
import { PersonaIcon } from '../utils/iconMap';

export default function PersonaSwitcher({ activePersonaId, onSelectPersona }) {
  return (
    <div className="finos-switcher-dock" role="navigation" aria-label="FinOS Persona Switcher">
      <div className="finos-persona-switcher">
        {PERSONA_ORDER.map((id) => {
          const cfg = PERSONA_CONFIGS[id];
          const isActive = id === activePersonaId;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectPersona(id)}
              className={`persona-switch-pill ${isActive ? 'active' : ''}`}
              style={{
                '--pill-accent': cfg.theme.accent,
                '--pill-glow': cfg.theme.glow
              }}
              aria-pressed={isActive}
            >
              <PersonaIcon name={cfg.badgeIcon} size={14} />
              <span>{cfg.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
