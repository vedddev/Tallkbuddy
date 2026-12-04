import { useState } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CustomSelect } from '../components/ui/CustomSelect'
import { MicrophoneDeviceSelect } from '../components/MicrophoneDeviceSelect'

const options = Array.from({ length: 10 }, (_, index) => ({ value: `language-${index}`, label: `Language ${index}` }))

function ControlledSelect() {
  const [value, setValue] = useState('language-0')
  return <><CustomSelect id="language-test" label="Target language" value={value} options={options} onChange={setValue} /><button type="button">Outside</button></>
}

describe('custom select', () => {
  it('searches, selects with the keyboard, and restores focus after Escape', async () => {
    render(<ControlledSelect />)
    const trigger = screen.getByRole('button', { name: /^Choose Target language:/ })
    fireEvent.click(trigger)
    const search = screen.getByRole('searchbox', { name: 'Search Target language' })
    await waitFor(() => expect(search).toHaveFocus())
    fireEvent.change(search, { target: { value: 'Language 8' } })
    expect(screen.getByRole('option', { name: 'Language 8' })).toBeInTheDocument()
    fireEvent.keyDown(search, { key: 'Enter' })
    expect(screen.getByLabelText('Target language')).toHaveValue('language-8')
    expect(trigger).toHaveFocus()
    fireEvent.click(trigger)
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Escape' })
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('supports mouse selection, outside dismissal, and disabled options', () => {
    const onChange = vi.fn()
    render(<><CustomSelect id="short" label="Short list" value="a" onChange={onChange} options={[{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta', disabled: true }, { value: 'c', label: 'Gamma' }]} /><button type="button">Outside</button></>)
    const trigger = screen.getByRole('button', { name: /^Choose Short list:/ })
    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    expect(screen.getByRole('option', { name: 'Beta' })).toBeDisabled()
    fireEvent.click(screen.getByRole('option', { name: 'Gamma' }))
    expect(onChange).toHaveBeenCalledWith('c')
    expect(trigger).toHaveFocus()
    fireEvent.click(trigger)
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Outside' }))
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('preserves exact device IDs and identifies browser default and labeled virtual inputs', () => {
    const onChange = vi.fn()
    const devices = [
      { kind: 'audioinput', deviceId: 'usb-id-1', label: 'USB microphone' },
      { kind: 'audioinput', deviceId: 'cable-id-2', label: 'CABLE Output (VB-Audio Virtual Cable)' },
    ] as MediaDeviceInfo[]
    render(<MicrophoneDeviceSelect devices={devices} value="" onChange={onChange} />)
    const trigger = screen.getByRole('button', { name: /^Choose Microphone device:/ })
    expect(trigger).toHaveTextContent('Browser default microphone')
    fireEvent.click(trigger)
    expect(screen.getByRole('option', { name: /CABLE Output/ })).toHaveTextContent('Virtual audio input')
    expect(screen.getByRole('option', { name: /CABLE Output/ }).querySelector('.lucide-cable')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('option', { name: /USB microphone/ }))
    expect(onChange).toHaveBeenCalledWith('usb-id-1')
    expect(screen.getByLabelText('Microphone device').querySelector('option[value="cable-id-2"]')).toBeInTheDocument()
  })
})
