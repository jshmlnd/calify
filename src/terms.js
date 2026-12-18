// Draft: have this reviewed before launch.
// The owner sets VITE_TAKEDOWN_EMAIL; without it the Library sync section stays hidden.
export const TAKEDOWN_EMAIL = import.meta.env.VITE_TAKEDOWN_EMAIL

export const TERMS = [
  'Cloud library sync stores copies of the songs you import so you can get them back on your other devices. It is part of Calify Pro.',
  'Only upload music you own or have the right to use. You are responsible for what you upload.',
  'Your cloud files are private. Only you can play or download them. Calify never shares them with other users.',
  'Each file can be up to 150 MB. Your cloud library can hold up to 10 GB.',
  'If your Pro plan ends, your files stay for 30 days and you can still download them. After that they are deleted. Your songs on this device are never touched.',
  'We may remove a file that breaks the law or someone else\u2019s rights, for example after a takedown request.',
  'You can delete your cloud files at any time from the cloud library screen.',
]
