/** Predictions for the word being typed, from a small list of common words, as the strip over the keys shows them. */
export type Suggestion = {
  label: string
  replacement: string
}

const WORDS = `
the and to of a in is it you that for on with this was are be have not at as or but from they we can
all one will so if about what there out up just like my your time get go when more no some would make
know see how think back good now very much need want new over also day well first even only after
here should because could people really something going thanks thank please sure maybe tomorrow tonight today
dinner lunch breakfast coffee tea water weekend week morning evening night meeting call message email phone
address name number password account login sign search settings profile photo photos picture video music
hello hi hey love great nice cool awesome okay yes yeah perfect home house work office school family friend
friends together where which who why place places restaurant order delivery store shopping list later soon
`
  .trim()
  .split(/\s+/)

const SENTENCE_START = ['I', 'The', "I'm"]
const MID_SENTENCE = ['the', 'and', 'to']

export function currentWord(textBefore: string): string {
  return /[A-Za-z']+$/.exec(textBefore)?.[0] ?? ''
}

/**
 * Three suggestions: the typed word, then the best guesses. iOS quotes the typed word on the left; Gboard leaves the
 * quotes off and draws the middle one, its best guess, in bold.
 */
export function suggestionsFor(textBefore: string, platform: 'ios' | 'android' = 'ios'): Suggestion[] {
  const suggestions = iosOrder(textBefore)
  if (platform === 'ios' || currentWord(textBefore) === '') {
    return suggestions
  }
  return suggestions.map((suggestion, index) => (index === 0 ? { label: suggestion.replacement, replacement: suggestion.replacement } : suggestion))
}

function iosOrder(textBefore: string): Suggestion[] {
  const word = currentWord(textBefore)
  if (word === '') {
    const atSentenceStart = textBefore.trim() === '' || /[.!?]\s*$/.test(textBefore)
    return (atSentenceStart ? SENTENCE_START : MID_SENTENCE).map((label) => ({ label, replacement: label }))
  }
  const lower = word.toLowerCase()
  const completions = WORDS.filter((candidate) => candidate.startsWith(lower) && candidate !== lower)
    .slice(0, 2)
    .map((candidate) => matchCase(candidate, word))
  return [
    { label: `"${word}"`, replacement: word },
    ...completions.map((completion) => ({ label: completion, replacement: completion })),
  ]
}

function matchCase(candidate: string, typed: string): string {
  if (typed.length > 1 && typed === typed.toUpperCase()) {
    return candidate.toUpperCase()
  }
  if (typed[0] === typed[0].toUpperCase()) {
    return candidate[0].toUpperCase() + candidate.slice(1)
  }
  return candidate
}
