import { describe, it, expect } from 'vitest'
import { cn } from './cn'

describe('cn', () => {
  it('merges tailwind classes, last one wins (tailwind-merge)', () => {
    expect(cn('p-2', 'p-4')).toBe('p-4')
  })

  it('filters out falsy values (clsx)', () => {
    const result = cn('text-sm', false && 'hidden', 'font-bold')
    expect(result).toContain('text-sm')
    expect(result).toContain('font-bold')
    expect(result).not.toContain('hidden')
  })

  it('handles undefined and null gracefully', () => {
    expect(cn('text-base', undefined, null as unknown as string)).toBe('text-base')
  })

  it('merges conflicting background colors', () => {
    expect(cn('bg-red-500', 'bg-blue-500')).toBe('bg-blue-500')
  })

  it('keeps token font sizes alongside text colours and merges them with each other', () => {
    expect(cn('text-body', 'text-foreground')).toBe('text-body text-foreground')
    expect(cn('text-caption', 'text-meta')).toBe('text-meta')
  })

  it('treats token font sizes and arbitrary sizes as one group, in either order', () => {
    expect(cn('text-[13px]', 'text-meta')).toBe('text-meta')
    expect(cn('text-meta', 'text-[13px]')).toBe('text-[13px]')
  })

  it('treats shadow-pop-coral and shadow-pop as separate groups, in either order', () => {
    expect(cn('shadow-pop-coral', 'shadow-pop')).toBe('shadow-pop-coral shadow-pop')
    expect(cn('shadow-pop', 'shadow-pop-coral')).toBe('shadow-pop shadow-pop-coral')
    expect(cn('shadow-hard-2', 'shadow-pop')).toBe('shadow-pop')
  })

  it('knows the gutter spacing', () => {
    expect(cn('p-4', 'p-gutter')).toBe('p-gutter')
    expect(cn('p-gutter', 'p-4')).toBe('p-4')
    expect(cn('px-gutter', 'px-4')).toBe('px-4')
    expect(cn('-mx-gutter', '-mx-4')).toBe('-mx-4')
  })

  it('keeps text-label beside colours, leading and sizes', () => {
    expect(cn('text-label', 'text-on-accent')).toBe('text-label text-on-accent')
    expect(cn('text-label', 'text-inherit')).toBe('text-label text-inherit')
    expect(cn('leading-tight', 'text-label')).toBe('leading-tight text-label')
    expect(cn('text-label', 'text-meta')).toBe('text-label text-meta')
  })
})
