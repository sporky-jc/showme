// Everyday words and noises kids write that the English dictionaries lack
// ("My popsicle melted.", "Bzzt went the robot."), so a right word is never
// called a spelling mistake. For the writing checks only (spelling.ts), like
// homeWords.ts: the safety rules never read it.
//
// In lower case. Extend freely, with words an American dictionary for kids
// would have, or that children's books print: nothing rude, no brand that
// needs a capital, and nothing one letter from a word kids misspell ("shink"
// for "shrink", "bing" for "being").
export const EVERYDAY_WORDS = new Set([
  // Animals
  "dragonfish",
  // Home and food
  "popsicle", "popsicles", "countertop", "countertops", "shoebox", "shoeboxes", "lightbulb", "lightbulbs",
  "bedsheet", "bedsheets", "placemat", "placemats", "spork", "sporks", "breadstick", "breadsticks", "hotdog",
  "hotdogs", "corndog", "corndogs", "donut", "donuts", "gummies", "slushie", "slushies", "boba", "ramen", "kimchi", "pho",
  "empanada", "empanadas", "s'more", "s'mores", "bbq", "sippy",
  // Clothes
  "onesie", "onesies", "jammies", "scrunchie", "scrunchies", "snowpants", "wetsuit", "wetsuits",
  // Play
  "treehouse", "treehouses", "pogo", "skatepark", "skateparks", "zipline", "ziplines", "ziplined", "ziplining",
  "dodgeball", "tetherball", "pickleball", "foosball", "playdate", "playdates", "glamping", "backflip", "backflips",
  "bellyflop", "bellyflops", "bellyflopped", "cannonballed", "cannonballing", "waterslide", "waterslides", "waterpark",
  "waterparks", "rollercoaster", "rollercoasters", "frisbee", "frisbees", "snowcone", "snowcones", "raincloud",
  "rainclouds", "plushie", "plushies", "stuffie", "stuffies", "squishies", "blankie", "blankies", "floatie", "floaties",
  "taekwondo", "moonwalked", "moonwalking", "beatbox", "beatboxed", "beatboxing", "walkie",
  // Screens and games
  "wifi", "livestream", "livestreams", "livestreamed", "livestreaming", "vlog", "vlogs", "vlogger", "vloggers",
  "gamers", "minigame", "minigames", "respawn", "respawns", "respawned", "respawning", "chatbot", "chatbots",
  "chromebook", "chromebooks", "noob", "noobs", "unfollow", "unfollowed",
  // Animals, and stories about them
  "capybara", "capybaras", "dino", "dinos", "velociraptor", "velociraptors", "megalodon", "megalodons",
  "goldendoodle", "labradoodle", "doggo", "doggos", "furball", "furballs", "starship", "starships",
  "supervillain", "supervillains",
  // People
  "nana", "nonna", "yaya", "grandkid", "grandkids", "bestie", "besties", "tweens", "owie", "owies",
  // Added after the count in tasks/better-tips-plan.md. (A test holds the
  // known misspellings: a word that lets one by can't come in)
  "speedrun", "speedruns", "sidequest", "leaderboard", "leaderboards", "esports", "livestreamer", "cringey", "bodyboard",
  "homeschool", "bookbag", "bookbags", "pupper", "puppers", "goldendoodles", "labradoodles", "guac", "froyo", "snickerdoodle",
  "snickerdoodles", "backflipped", "frontflip", "frontflips", "splashpad", "snowpile", "firepit", "marshmallowy", "peanutty",
  "glugged", "glugging", "booped", "booping",
  // How things look and feel
  "hangry", "goopy", "gloopy", "slurpy", "snuggly", "sparklier", "scaredy",
]);

// More of the same, kept apart so a test can hold this rule for each: none is
// one letter from an ordinary word, so none can hide a slip of it. They're
// right words our "is it a real word?" tests turned up, and others like them
// (tasks/more-words-plan.md).
export const MORE_WORDS = new Set([
  // Food
  "injera", "biryani", "bibimbap", "bulgogi", "gyoza", "gyozas", "onigiri", "takoyaki", "okonomiyaki", "laksa", "lumpia",
  "pancit", "sinigang", "calamansi", "jollof", "egusi", "ugali", "pupusa", "pupusas", "tostones", "mofongo", "ceviche",
  "taquito", "taquitos", "chimichanga", "chimichangas", "pakora", "pakoras", "jalebi", "falafel", "falafels", "tahini",
  "shawarma", "shawarmas", "knafeh", "halloumi", "fattoush", "shakshuka", "challah", "rugelach", "babka", "kugel",
  "pierogis", "varenyky", "syrniki", "stroopwafel", "stroopwafels", "panettone", "cannoli", "cannolis", "gelato", "biltong",
  "lamington", "lamingtons", "durian", "durians", "rambutan", "rambutans", "mangosteen", "mangosteens",
  "jackfruit", "spanakopita", "khachapuri", "tteokbokki", "banchan", "beignet", "beignets", "funfetti",
  // Clothes
  "hanbok", "hanboks", "yukata", "yukatas", "hakama", "sherwani", "sherwanis", "lehenga", "lehengas", "dupatta", "dupattas",
  "kurta", "kurtas", "salwar", "abaya", "abayas", "keffiyeh", "keffiyehs", "kippah", "kippahs", "agbada", "agbadas",
  "huipil", "huipils", "guayabera", "guayaberas", "cheongsam", "cheongsams", "lederhosen", "ushanka", "ushankas",
  // Animals
  "quokka", "quokkas", "pangolin", "pangolins", "binturong", "binturongs", "blobfish", "dugong", "dugongs", "gerenuk",
  "gerenuks", "kinkajou", "kinkajous", "mudskipper", "mudskippers", "nudibranch", "nudibranches", "numbat", "numbats",
  "shoebill", "shoebills", "tardigrade", "tardigrades", "aardwolf", "caracal", "caracals", "gharial", "gharials", "jerboa",
  "jerboas", "kakapo", "kakapos", "pademelon", "pademelons", "potoo", "potoos", "tuatara", "tuataras", "capuchin",
  "capuchins", "ankylosaurus", "spinosaurus", "pteranodon", "pteranodons", "ichthyosaur", "ichthyosaurs", "therizinosaurus",
  "brachiosaurus", "allosaurus", "diplodocus", "parasaurolophus", "pachycephalosaurus", "plesiosaur", "plesiosaurs",
  "mosasaur", "mosasaurs", "pterosaur", "pterosaurs", "ammonite", "ammonites", "maltipoo", "maltipoos",
  // Nature
  "derecho", "graupel", "petrichor", "bioluminescent", "mycelium", "plumeria", "frangipani", "rafflesia",
  "ocotillo", "magnetar", "magnetars",
  // Music and dance
  "djembe", "djembes", "kalimba", "kalimbas", "mbira", "mbiras", "guzheng", "shamisen", "shamisens", "steelpan", "steelpans",
  "charango", "charangos", "euphonium", "euphoniums", "bhangra", "capoeira", "bachata", "dabke", "hopak",
  // Play
  "kendama", "kendamas", "parcheesi", "pachisi", "mahjong", "shogi", "xiangqi", "petanque", "kabaddi", "aikido", "futsal",
  "takraw", "bouldering", "slackline", "slacklines", "slacklining", "kickflip", "kickflips", "speedrunner", "speedrunners",
  "cutscene", "cutscenes", "roguelike", "roguelikes", "diabolo", "diabolos", "cornhole", "skeeball", "jumpscare",
  "jumpscares", "cosplayed", "wakeboard", "wakeboards", "wakeboarding", "paddleboard", "paddleboards", "paddleboarding",
  // Everyday
  "photobomb", "photobombed", "photobombing", "staycation", "staycations", "doomscrolling",
  // People
  "halmoni", "haraboji", "yiayia", "zayde", "papou", "nonno", "wujek", "farfar",
]);

// More noises. Not in SOUND_WORDS (soundWords.ts): code alone would then say
// a Tell that asks for a sound word has one, with no helper asked.
export const MORE_NOISES = new Set([
  "bzt", "glug", "glub", "blub", "blorp", "boop", "boingo", "sproing", "ploink", "ploosh", "squoosh", "fwoosh",
  "fwish", "fwip", "fwap", "fwomp", "fwump", "flump", "thwump", "thwap", "thwip", "bwomp", "whump", "womp", "schlop",
  "shlop", "shloop", "shlurp", "gloop", "schwing", "schwoop", "shwoosh", "zwip", "zwoop", "zoink", "zoinks", "yoink",
  "skree", "scritch", "skritch", "rawr", "arf", "awoo", "aroo", "waah", "badum", "chugga", "kablooey", "bawk", "splorp", "ptooey",
  "kaching", "tada", "tss", "fss", "ratatat", "ratatatat", "glorp", "blorg", "zorp", "florp", "splorch", "splork",
  "sproink", "spoing", "skreek", "fweep", "bweep", "bloopity", "wubba", "wub", "wubwub", "whoomp", "whoomph",
  "fwoomp", "foomp", "floomp", "flomp", "glurp", "glurk", "gurgly", "slorp", "shlorp", "shlump", "schlump", "chonk",
  "ploop", "plorp", "doink", "yoinks", "zork", "zwoosh", "voosh", "vroosh", "vwoosh", "vwoom", "vrrp", "vworp",
  "tikka", "tinkly", "brring", "dingaling", "badoom", "budum", "badump", "kablam", "kablooie", "kaboing", "kapowie",
  "kerflooey", "kerplop", "kersplash", "hachoo", "blurble", "snork", "snurk", "honkity", "mrow", "mrowr", "meowr",
  "meep", "bork", "borf", "wuf", "buhbump",
]);
