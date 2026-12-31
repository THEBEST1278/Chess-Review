import { h } from 'preact';
import type { Material } from '../lib/captured';
import type { Color } from '../lib/types';
import { ROLES } from './Board';

/** The pieces a player has taken, and by how much they are ahead. */
export function Captured({ material, color }: { material: Material; color: Color }) {
  const taken = material.taken[color];
  const ahead = color === 'w' ? material.lead : -material.lead;
  const of = color === 'w' ? 'black' : 'white';
  const label = `${taken.length ? `Captured: ${taken.map((t) => ROLES[t]).join(', ')}.` : 'No captures yet.'}${ahead > 0 ? ` Ahead by ${ahead}.` : ''}`;
  return (
    <span class="captured cg-wrap" role="img" aria-label={label} title={taken.length || ahead > 0 ? label : undefined}>
      {taken.map((t, i) => (
        <span key={i} class={`captured-piece ${t !== taken[i - 1] ? 'first' : ''}`}>
          {h('piece', { class: `${ROLES[t]} ${of}` })}
        </span>
      ))}
      {ahead > 0 && <span class="captured-lead">+{ahead}</span>}
    </span>
  );
}
