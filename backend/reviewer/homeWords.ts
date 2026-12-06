// Words from home that kids in English classes write ("My abuela made
// tamales"), and the English dictionaries lack. For the writing checks
// only (spelling.ts), like soundWords.ts: the safety rules never read it.
// In lower case, without accents ("tia" also matches "tía"). Only words a
// teacher would happily see in an English sentence: nothing that's slang,
// or rude somewhere. Words the dictionaries already have (tortilla,
// enchilada, piñata, jalapeño, café once the accents are folded) needn't
// be here. Added Dec 1 (the owner's choice), after "My abuela wrapped me
// in her wool rebozo" was sent back with the spelling tip.
export const HOME_WORDS = new Set([
  // Family
  "abuela", "abuelas", "abuelo", "abuelos", "abuelita", "abuelito", "tia", "tias", "tio", "tios", "mija", "mijo",
  // Food
  "tamal", "horchata", "churro", "churros", "elote", "elotes", "pozole", "menudo", "dulce", "dulces",
  "paleta", "paletas", "arroz", "frijoles", "sopapilla", "sopapillas", "atole", "champurrado",
  // Things and days
  "rebozo", "rebozos", "sarape", "sarapes", "loteria", "quinceanera", "quinceaneras",
]);
