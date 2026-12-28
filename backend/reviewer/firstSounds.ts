// How a word starts, by its sound: "phone" and "fish" the same, "city" and
// "cat" not. For alliteration (techniques.ts). A few spelling rules, and
// the words that break them. No AI, nothing sent anywhere.
const RULES: [RegExp, string][] = [
  [/^[aeiou]/, "vowel"],
  [/^sch/, "s"],
  [/^sh/, "sh"],
  [/^ch/, "ch"],
  [/^ph/, "f"],
  [/^[kgp]n/, "n"],
  [/^wr/, "r"],
  [/^who/, "hh"],
  [/^wh/, "w"],
  [/^th/, "th"],
  [/^ps/, "s"],
  [/^c[eiy]/, "s"],
  [/^g[eiy]/, "jh"],
  [/^[ckq]/, "k"],
  [/^j/, "jh"],
  [/^h/, "hh"],
  [/^x/, "z"],
];
export const bySpelling = (word: string) => RULES.find(([starts]) => starts.test(word))?.[1] ?? word[0];

// Everyday words, their forms and common first names that break the rules
// ("chef", "girl", "hour", "one", "unicorn"), by the sound they do start
// with. Picked once from the CMU Pronouncing Dictionary
// (github.com/cmusphinx/cmudict): each word there that our spelling check
// knows and the rules above get wrong, less rare and medical words. Its
// notice:
//
// Copyright (C) 1993-2015 Carnegie Mellon University. All rights reserved.
//
// Redistribution and use in source and binary forms, with or without
// modification, are permitted provided that the following conditions
// are met:
//
// 1. Redistributions of source code must retain the above copyright
//    notice, this list of conditions and the following disclaimer.
//    The contents of this file are deemed to be source code.
//
// 2. Redistributions in binary form must reproduce the above copyright
//    notice, this list of conditions and the following disclaimer in
//    the documentation and/or other materials provided with the
//    distribution.
//
// This work was supported in part by funding from the Defense Advanced
// Research Projects Agency, the Office of Naval Research and the National
// Science Foundation of the United States of America, and by member
// companies of the Carnegie Mellon Sphinx Speech Consortium. We acknowledge
// the contributions of many volunteers to the expansion and improvement of
// this dictionary.
//
// THIS SOFTWARE IS PROVIDED BY CARNEGIE MELLON UNIVERSITY ``AS IS'' AND
// ANY EXPRESSED OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO,
// THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR
// PURPOSE ARE DISCLAIMED.  IN NO EVENT SHALL CARNEGIE MELLON UNIVERSITY
// NOR ITS EMPLOYEES BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
// SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
// LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
// DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
// THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
// (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
// OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
const EXCEPTIONS: Record<string, string> = {
  ch:
    "cellist cello ciao",
  dh:
    "than that the thee their theirs them themselves then there these they this those thou though thous thus thy thyself",
  g:
    "gear gearbox gearboxes geared gearing gears gecko geckos geek geeks geeky geese geisha gesundheit get getaway getaways " +
    "gets getting geyser geysers gibberish gibbon gibbons gibson giddy gift gifted gifting gifts gig gigabyte gigabytes " +
    "gigging giggle giggled giggles giggling giggly gigs gill gills gimme gimmick gimmickry gimmicks gimmicky gingham girdle " +
    "girl girlfriend girlfriends girlhood girlish girlishly girls girth give giveaway giveaways giveback givebacks given " +
    "givens giver givers gives giving gizmo gizmos",
  hh:
    "jalapeno jalapenos jojoba jose",
  k:
    "chameleon chamomile chaos chaotic character characteristic characteristically characteristics characterization " +
    "characterizations characterize characterized characterizes characterizing characters charisma charismatic charismatics " +
    "chasm chem chemical chemically chemicals chemist chemistry chemists chemo chemotherapy chloe chloride chlorinate " +
    "chlorinated chlorinating chlorine chloroform chlorophyll chloroplast chloroplasts choir choirs cholesterol choral " +
    "chorale chorals chord chordates chords choreograph choreographed choreographer choreographers choreographic " +
    "choreographing choreography chorus choruses chris christen christened christening christian christopher chromatography " +
    "chrome chromium chromosomal chromosome chromosomes chronic chronically chronicle chronicled chronicler chroniclers " +
    "chronicles chronicling chronological chronologically chronologies chronology chrysalis chrysanthemum chrysanthemums",
  n:
    "mnemonic mnemonics",
  sh:
    "chagrin chagrined champagne champagnes chandelier chandeliers chaperone chaperones chaperoning charade charades " +
    "charlotte chartreuse chateau chateaux chauffeur chauffeured chauffeurs chef chefs chevron chic chiffon chivalry chute " +
    "chutes schadenfreude schmaltz schmooze schmoozing schnauzer schnook schnooks sean sugar sugarcane sugared sugars sugary " +
    "sure surely surer surest",
  t:
    "thomas",
  vowel:
    "heir heiress heiresses heirloom heirlooms heirs herb herbal herbalist herbalists herbs honest honestly honesty honor " +
    "honorable honorably honorary honored honoring honors honour honourable honourably honoured hour hourglass hourglasses " +
    "hourly hours",
  w:
    "juan once one oneness ones oneself onetime whoa whoop whooped whoopee whooping whoops whoosh whopper whoppers whopping",
  y:
    "eucalyptus eugenic eugenics eulogies eulogize eulogized eulogy eureka euro europium euros ewe ewer ewers ewes ubiquitous " +
    "ubiquity ukulele unicorn unicorns unicycle unicycles unified uniform uniformed uniformity uniformly uniforms unify " +
    "unifying union unique uniquely uniqueness unison unit unitary unite united unites uniting units unity universal " +
    "universality universally universe universes universities university uranium usable use used useful usefully usefulness " +
    "useless user username usernames users uses using usual usually utensil utensils utilities utility utopia utopias",
  z:
    "czar czarist czars tsar",
  zh:
    "genre genres",
};
const SOUND_OF = new Map(Object.entries(EXCEPTIONS).flatMap(([sound, words]) => words.split(" ").map((word) => [word, sound] as const)));

// The word in small letters. ("chef's" starts like "chef")
export const firstSound = (word: string) => {
  const plain = word.replace(/'s$/, "");
  return SOUND_OF.get(plain) ?? bySpelling(plain);
};
