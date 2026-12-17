import { render } from '@testing-library/react'
import { expect, it } from 'vitest'
import { MeasuredWaveform } from '../components/MeasuredWaveform'

it('uses measured capture activity and stays still when input is silent or unavailable', () => {
  const view = render(<MeasuredWaveform level={0} />)
  const heights = () => [...view.container.querySelectorAll('.capture-level-bar')].map((bar) => (bar as HTMLElement).style.height)
  expect(heights()).toEqual(['3px', '3px', '3px', '3px', '3px'])
  view.rerender(<MeasuredWaveform level={0.5} />)
  expect(heights()).toEqual(['8px', '10px', '12px', '10px', '8px'])
  view.rerender(<MeasuredWaveform level={Number.NaN} />)
  expect(heights()).toEqual(['3px', '3px', '3px', '3px', '3px'])
})
