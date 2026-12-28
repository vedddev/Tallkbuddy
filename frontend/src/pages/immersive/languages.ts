/** The languages TalkBuddy translates, with their own names and a sample sentence. */
export type LanguageCode = 'en' | 'hi' | 'mr' | 'es' | 'de' | 'fr' | 'ja' | 'ru' | 'zh-CN' | 'ko'

export type LandingLanguage = { code: LanguageCode; name: string; nativeName: string; sample: string }

export const landingLanguages: readonly LandingLanguage[] = [
  { code: 'en', name: 'English', nativeName: 'English', sample: 'Can we move the meeting to Thursday?' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', sample: 'क्या हम मीटिंग गुरुवार को रख सकते हैं?' },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी', sample: 'आपण मीटिंग गुरुवारी ठेवू शकतो का?' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', sample: '¿Podemos pasar la reunión al jueves?' },
  { code: 'de', name: 'German', nativeName: 'Deutsch', sample: 'Können wir das Meeting auf Donnerstag verschieben?' },
  { code: 'fr', name: 'French', nativeName: 'Français', sample: 'On peut déplacer la réunion à jeudi ?' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語', sample: '会議を木曜日に変更できますか？' },
  { code: 'ru', name: 'Russian', nativeName: 'Русский', sample: 'Можем перенести встречу на четверг?' },
  { code: 'zh-CN', name: 'Chinese (Mandarin)', nativeName: '中文', sample: '我们能把会议改到星期四吗？' },
  { code: 'ko', name: 'Korean', nativeName: '한국어', sample: '회의를 목요일로 옮길 수 있을까요?' },
]

export function landingLanguage(code: LanguageCode): LandingLanguage {
  return landingLanguages.find((language) => language.code === code)!
}
