import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { api } from '../lib/api'
import { squareJpeg } from '../lib/profilePicture'

type ProfilePictureState = { picture: string | null; change: (file: File) => Promise<void>; remove: () => Promise<void> }
const ProfilePictureContext = createContext<ProfilePictureState>({ picture: null, change: async () => {}, remove: async () => {} })

/** Holds the signed-in user's picture so every place that shows it changes together. */
export function ProfilePictureProvider({ children }: { children: ReactNode }) {
  const [picture, setPicture] = useState<string | null>(null)
  const changed = useRef(false)

  useEffect(() => {
    let active = true
    // Without a picture, or if it cannot load, the initials stay in place.
    api.picture().then(({ image }) => { if (active && !changed.current) setPicture(image) }).catch(() => {})
    return () => { active = false }
  }, [])

  const change = useCallback(async (file: File) => {
    const image = await squareJpeg(file)
    await api.savePicture(image)
    changed.current = true
    setPicture(image)
  }, [])
  const remove = useCallback(async () => {
    await api.removePicture()
    changed.current = true
    setPicture(null)
  }, [])

  return <ProfilePictureContext.Provider value={{ picture, change, remove }}>{children}</ProfilePictureContext.Provider>
}

export const useProfilePicture = () => useContext(ProfilePictureContext)
