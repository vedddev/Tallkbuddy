/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const css = readFileSync('src/styles.css', 'utf8')

function block(selector: string): string {
  const escaped = selector.replace('.', '\\.')
  const match = css.match(new RegExp(`${escaped} \\{([^}]+)\\}`))
  if (!match) throw new Error(`Missing ${selector} theme`)
  return match[1]
}

function token(source: string, name: string): string {
  const value = source.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1]?.trim()
  if (!value) throw new Error(`Missing ${name} token`)
  return value.startsWith('var(--') ? token(block(':root'), value.slice(6, -1)) : value
}

function luminance(hex: string): number {
  const channels = hex.match(/[\da-f]{2}/gi)?.map((part) => parseInt(part, 16) / 255)
  if (!channels || channels.length !== 3) throw new Error(`Invalid color ${hex}`)
  const [red, green, blue] = channels.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  return red * 0.2126 + green * 0.7152 + blue * 0.0722
}

function contrast(first: string, second: string): number {
  const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a)
  return (lighter + 0.05) / (darker + 0.05)
}

it('keeps branded buttons and accent text readable in dark and light themes', () => {
  const light = block(':root')
  const dark = block(':root.dark')
  expect(token(light, 'brand-primary')).toBe('#38bdf8')
  expect(token(light, 'brand-secondary')).toBe('#0ea5e9')
  expect(token(light, 'brand-highlight')).toBe('#7dd3fc')
  expect(token(light, 'brand-hover')).toBe('#0284c7')
  for (const theme of [light, dark]) {
    expect(contrast(token(theme, 'color-primary'), token(theme, 'color-primary-contrast'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(token(theme, 'color-primary-hover'), token(theme, 'color-primary-contrast'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(token(theme, 'color-accent'), token(theme, 'color-bg'))).toBeGreaterThanOrEqual(4.5)
  }
})
