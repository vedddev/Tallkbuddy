// Regenerate the isolated landing stylesheet after changing intro-source.css.
// Run from frontend/: node scripts/scope-intro-css.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'
import postcss from 'postcss'

const here = dirname(fileURLToPath(import.meta.url))
const source = resolve(here, '../src/pages/immersive/intro-source.css')
const destination = resolve(here, '../src/pages/immersive/intro.css')
const root = postcss.parse(readFileSync(source, 'utf8'), { from: source })

root.walkRules(rule => {
  if (rule.parent.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return
  rule.selector = [...new Set(rule.selector.split(',').map(raw => {
    const selector = raw.trim()
    if (selector === ':root' || selector === 'html' || selector === 'body' || selector === '#root' || selector === '.site') return '.intro-site'
    if (selector.startsWith('.site ')) return `.intro-site${selector.slice(5)}`
    if (selector.startsWith('.site:')) return `.intro-site${selector.slice(5)}`
    return `.intro-site ${selector}`
  }))].join(', ')
})
root.walkAtRules('keyframes', rule => { if (rule.params === 'cue') rule.params = 'intro-cue' })
root.walkDecls('animation', declaration => { declaration.value = declaration.value.replace(/\bcue\b/g, 'intro-cue') })
root.prepend(postcss.comment({ text: 'Generated from intro-source.css; scoped to the public landing page.' }))
root.append(postcss.parse('html:has(.intro-site){scroll-behavior:smooth}@media(prefers-reduced-motion:reduce){html:has(.intro-site){scroll-behavior:auto}}'))
root.append(postcss.parse('.intro-site .hero-content h1{margin-bottom:42px}.intro-site .section-heading h2,.intro-site .demo-copy h2{margin-bottom:28px}@media(max-width:450px){.intro-site .hero-content h1{margin-bottom:34px}}'))
writeFileSync(destination, root.toString(), 'utf8')
