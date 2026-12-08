import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// tailwind-merge only knows Tailwind's own scales. Unregistered, it files `text-body`
// as a text colour (so `text-body text-foreground` loses the size), and keeps
// conflicting `shadow-hard-N` / `shadow-pop` / `p-gutter` / `duration-*` / `z-*` pairs together.
const twMerge = extendTailwindMerge<'shadow-pop-hue' | 'text-label'>({
  extend: {
    theme: { spacing: ['gutter'] },
    classGroups: {
      'font-size': [{ text: ['caption', 'meta', 'body', 'title', 'section', 'page', 'display'] }],
      shadow: [{ shadow: ['hard-1', 'hard-2', 'hard-3', 'hard-4', 'hard-5', 'pressed', 'pop', 'cta', 'soft', 'soft-lg'] }],
      'text-label': ['text-label'],
      'shadow-pop-hue': [{ 'shadow-pop': ['coral', 'sun', 'teal', 'ink', 'current'] }],
      duration: [{ duration: ['fast', 'base', 'slow', 'exit'] }],
      z: [{ z: ['map-overlay', 'sticky', 'overlay', 'progress'] }],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
