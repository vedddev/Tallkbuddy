import { useAuth } from '../contexts/AuthContext'
import { useProfilePicture } from '../contexts/ProfilePictureContext'

/** The signed-in user's picture, or their initials. The name always appears beside it, so it is decorative. */
export function Avatar({ className }: { className: string }) {
  const { user } = useAuth()
  const { picture } = useProfilePicture()
  return picture
    ? <img src={picture} alt="" className={`${className} object-cover`} />
    : <span className={className} aria-hidden="true">{user?.name.slice(0, 2).toUpperCase()}</span>
}
