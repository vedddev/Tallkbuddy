import { Cable, Mic2 } from 'lucide-react'
import { CustomSelect, type SelectOption } from './ui/CustomSelect'

export function MicrophoneDeviceSelect({ devices, value, onChange, disabled }: {
  devices: readonly MediaDeviceInfo[]; value: string; onChange: (id: string) => void; disabled?: boolean
}) {
  const options: SelectOption[] = [
    { value: '', label: 'Browser default microphone', description: 'Default input selected by your browser', icon: <Mic2 size={16} /> },
    ...devices.filter((device) => device.kind === 'audioinput' && device.deviceId).map((device, index) => {
      const virtual = /cable|virtual|voicemeeter|loopback/i.test(device.label)
      return {
        value: device.deviceId,
        label: device.label || `Microphone ${index + 1} (grant permission to see name)`,
        description: device.label ? virtual ? 'Virtual audio input' : 'Audio input device' : 'Name available after permission',
        icon: virtual ? <Cable size={16} /> : <Mic2 size={16} />,
      }
    }),
  ]
  return <CustomSelect id="microphone-device" label="Microphone device" value={value} onChange={onChange} disabled={disabled} options={options} className="max-w-md" />
}
