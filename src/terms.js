// Draft: have this reviewed before launch.
// The owner sets VITE_TAKEDOWN_EMAIL; without it the Library sync section stays hidden.
export const TAKEDOWN_EMAIL = import.meta.env.VITE_TAKEDOWN_EMAIL

export const TERMS = [
  'Cloud library sync stores copies of the songs you import so you can get them back on your other devices. It is part of Calify Pro.',
  'You own what you upload. Only upload music you have the right to keep, and you are responsible for it.',
  'Your files are private to you. Only you can play or download them, and Calify never shares them with other users.',
  'Each file can be up to 150 MB. Your cloud library can hold up to 10 GB.',
  'Your files are deleted 30 days after your Pro plan ends. Until then you can still download them. Your songs on this device are never touched.',
  'Calify may remove a file after a valid complaint from a rights-holder.',
  'To send a complaint, write to the takedown address below.',
  'You can delete your cloud files at any time from the cloud library screen.',
]
