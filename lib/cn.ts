import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// Without these, tailwind-merge reads `text-body` as a colour and lets
// `text-foreground` delete it, and drops every `shadow-hard-N` after a `shadow-pop`.
const twMerge = extendTailwindMerge<'shadow-pop-hue'>({
  extend: {
    classGroups: {
      'font-size': [{ text: ['caption', 'meta', 'body', 'title', 'section', 'page', 'display'] }],
      shadow: [{ shadow: ['hard-1', 'hard-2', 'hard-3', 'hard-4', 'hard-5', 'pressed', 'pop', 'cta', 'soft', 'soft-lg'] }],
      'shadow-pop-hue': [{ 'shadow-pop': ['coral', 'sun', 'teal', 'ink', 'current'] }],
      duration: [{ duration: ['fast', 'base', 'slow', 'exit'] }],
      z: [{ z: ['map-overlay', 'sticky', 'overlay', 'progress'] }],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
