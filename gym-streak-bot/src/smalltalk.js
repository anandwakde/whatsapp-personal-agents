// Built-in chit-chat for Haste, no AI needed. Replies in the same style the
// person typed: English, Hinglish (English letters), Marathi (English letters)
// or Devanagari.

const DEVANAGARI = /[\u0900-\u097F]/;
const MARATHI = /\b(aahes|aahe|ahe|ahes|kay|kasa|kashi|kasha|zala|jhala|bhari|mast\s*re|tula|mala|ka\s*re|re\s*bhau|bhau|nako|kuthe)\b|आहे|काय|कसा|कशी|तुला|मला|झाला/i;
const HINDI = /\b(kaise|kaisa|kaisi|kese|kesa|kesi|kya|kyaa|kia|hai|h|hain|ho|tum|tu|tuh|hum|mai|main|mein|mujhe|muje|tujhe|tuje|aap|ap|nahi|nahin|nhi|nai|bhai|bhaiya|yaar|yar|yr|accha|acha|achha|bahut|bohot|bht|mera|tera|apna|chal|kar|kr|krna|karna|kyu|kyun|kyon|bata|bta|bol|sun|abe|arre|haan|kab|kaha|kahan|kidhar|idhar|udhar|scene|sahi|theek|thik|kuch|kuchh|sab)\b/i;

export function styleOf(text) {
  if (DEVANAGARI.test(text)) return MARATHI.test(text) ? "mrdev" : "dev";
  if (MARATHI.test(text)) return "mr";
  if (HINDI.test(text)) return "hi";
  return "en";
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];

// Each topic: words that trigger it, and replies per style. {name} is filled in.
const TOPICS = [
  {
    id: "media_help",
    match: /\b(memes?|gifs?|stickers?)\b/i,
    en: [
      "Yes! 😎 Send a photo with the caption *Haste meme: top text | bottom text* (or reply to any photo with it). Also try *Haste gif* for a dramatic zoom GIF, or *Haste sticker*. No text? I'll pick a gym caption myself.",
    ],
    hi: [
      "Haan bilkul! 😎 Photo bhej caption ke saath *Haste meme: upar ka text | neeche ka text* (ya kisi photo pe reply kar). *Haste gif* se zoom wala GIF, *Haste sticker* se sticker. Text nahi diya toh main khud gym wala caption daal dunga.",
    ],
    mr: [
      "Ho nakkich! 😎 Photo pathav caption sobat *Haste meme: varcha text | khalcha text* (kinva photo la reply kar). *Haste gif* ne zoom GIF, *Haste sticker* ne sticker. Text nahi dila tar mi gym caption takto.",
    ],
  },
  {
    id: "insult",
    match: /\b(stupid|idiot|dumb|useless|bakwas|bekar|bekaar|pagal|paagal|gadha|ullu|faltu|shut up|chup|nalla|bewakoof|bewkoof|loser|bot sucks|you suck|moron|bc|mc)\b|पागल|बकवास|गधा|बेकार|बेवकूफ|मूर्ख|वेडा|गाढव/i,
    en: [
      "Big words from someone who skipped leg day 😏",
      "I'd roast you back {name}, but your streak already did 🔥",
      "Insulting a bot? That's your cardio for today, {name}? 😂",
      "Noted {name}. Added to my list of things that don't hurt as much as your last PR 💀",
    ],
    hi: [
      "Itna gussa? Pehle gym toh ja le {name} 😏",
      "Bhai {name}, mujhe gaali dene se biceps nahi bante 😂",
      "Mujhe bolne se pehle apni streak dekh le {name} 💀",
      "Chal chal {name}, itni energy squats mein laga 💪",
    ],
    mr: [
      "Evdha raag? Adhi gym la ja {name} 😏",
      "{name} bhau, mala bolun biceps nahi banat 😂",
      "Mala bolnyaadhi tujhi streak bagh {name} 💀",
    ],
    dev: ["इतना गुस्सा? पहले जिम तो जा ले {name} 😏", "मुझे गाली देने से बाइसेप्स नहीं बनते {name} 😂"],
    mrdev: ["एवढा राग? आधी जिमला जा {name} 😏", "मला बोलून बायसेप्स नाही बनत {name} 😂"],
  },
  {
    id: "howareyou",
    match: /\b(how are (you|u)|how r u|how('s| is) it going|wassup|whats up|what's up|sup|(kaise|kese|kaisa|kesa|kaisi|kesi) (ho|hai|h|he|hain)|kya haal|kya hal|kya scene|kya chal raha|kya chal rha|kya kr rha|kya kar raha|kasa aahes|kashi aahes|kay chalu|kay mhantos|kay mhanto)\b|कैसे हो|कैसा है|क्या हाल|कसा आहेस|कशी आहेस|काय चालू/i,
    en: ["All good {name}! Just sitting here guarding everyone's streaks 🔥 You?", "Better than your rest days, {name} 😎 How's training going?", "Fit and fine {name} 💪 Did you hit the gym today?"],
    hi: ["Ekdum mast {name}! Sab ki streak sambhal raha hoon 🔥 Tu bata?", "Badhiya {name} 😎 Aaj gym gaya ki nahi?", "Fit hoon bhai {name} 💪 Tu suna, kya chal raha hai?"],
    mr: ["Ekdam mast {name}! Sagalyanchi streak sambhaltoy 🔥 Tu sang?", "Bhari {name} 😎 Aaj gym la gelas ka?"],
    dev: ["एकदम मस्त {name}! सबकी स्ट्रीक संभाल रहा हूँ 🔥 तुम बताओ?", "बढ़िया {name} 😎 आज जिम गए कि नहीं?"],
    mrdev: ["एकदम मस्त {name}! सगळ्यांची स्ट्रीक सांभाळतोय 🔥 तू सांग?", "भारी {name} 😎 आज जिमला गेलास का?"],
  },
  {
    id: "goodnight",
    match: /\b(good night|goodnight|gn|shubh ratri|so ja|sleep well|jhopto|zopto)\b|शुभ रात्रि|शुभ रात्री|गुड नाइट/i,
    en: ["Good night {name} 😴 Muscles grow while you sleep, so sleep big.", "Night {name}! Tomorrow's check-in is already waiting 💪"],
    hi: ["Good night {name} 😴 So ja, muscles neend mein hi bante hain.", "Shubh ratri {name}! Kal ka check-in mat bhoolna 💪"],
    mr: ["Good night {name} 😴 Zop chhan ghe, muscles zopetach vadhtat.", "Shubh ratri {name}! Udyacha check-in visru nakos 💪"],
    dev: ["शुभ रात्रि {name} 😴 अच्छी नींद लो, मसल्स नींद में ही बनते हैं।"],
    mrdev: ["शुभ रात्री {name} 😴 छान झोप घे, मसल्स झोपेतच वाढतात."],
  },
  {
    id: "greeting",
    match: /^(hi+|hello+|hey+|hola|yo|namaste|namaskar|good morning|gm|morning|ram ram|jai maharashtra)\b|नमस्ते|नमस्कार|सुप्रभात|राम राम/i,
    en: ["Hey {name} 👋 Gym today or are we making excuses?", "Morning energy, {name}! 🔥 What are we training today?", "Yo {name} 👋 Your streak says hi."],
    hi: ["Kya haal {name} 👋 Aaj gym ka plan hai na?", "Namaste {name} 🙏 Aaj kya train kar rahe ho?"],
    mr: ["Namaskar {name} 🙏 Aaj gym cha plan aahe na?", "Kay re {name} 👋 Aaj kay train karnar?"],
    dev: ["नमस्ते {name} 🙏 आज जिम का प्लान है ना?"],
    mrdev: ["नमस्कार {name} 🙏 आज जिमचा प्लान आहे ना?"],
  },
  {
    id: "thanks",
    match: /\b(thanks|thank you|thank u|thx|ty|dhanyavad|dhanyawad|shukriya|thank you re|aabhar)\b|धन्यवाद|शुक्रिया|आभार/i,
    en: ["Anytime {name} 🤝", "That's what gym buddies are for 💪", "No problem {name}, now go lift something 😄"],
    hi: ["Arre koi baat nahi {name} 🤝", "Gym buddy kis liye hai bhai 💪"],
    mr: ["Kahi nahi re {name} 🤝", "Gym buddy kashasathi aahe mag 💪"],
    dev: ["अरे कोई बात नहीं {name} 🤝"],
    mrdev: ["काही नाही रे {name} 🤝"],
  },
  {
    id: "praise",
    match: /\b(good bot|love you|love u|you('re| are) (the best|awesome|great|cool)|nice bot|awesome|legend|mast|bhari|zabardast|kamaal|kamal)\b|बढ़िया|ज़बरदस्त|कमाल|भारी|मस्त/i,
    en: ["Stop it {name}, you'll make my code blush 😳", "I know 😎 Now match my energy at the gym.", "Love you too {name} ❤️ Your streak, even more."],
    hi: ["Bas kar {name}, sharma jaaunga 😳", "Pata hai 😎 Ab gym mein bhi aisi energy dikha."],
    mr: ["Pure kar {name}, laajtoy mi 😳", "Mahit aahe 😎 Aata gym madhe pan hich energy dakhav."],
    dev: ["बस करो {name}, शरमा जाऊँगा 😳"],
    mrdev: ["पुरे कर {name}, लाजतोय मी 😳"],
  },
  {
    id: "joke",
    match: /\b(joke|jokes|make me laugh|funny|chutkula|mazak|majak|vinod|hasa)\b|जोक|चुटकुला|विनोद/i,
    en: [
      "Why did the dumbbell break up with the barbell? It needed more space to grow 🏋️",
      "I told my trainer I want to do the splits. He asked how flexible I am. I said I can't make Tuesdays 😂",
      "My favourite exercise? A cross between a lunge and a crunch. It's called lunch 🍔",
      "Leg day is like a group project. Everyone suddenly has an excuse 😏",
    ],
    hi: [
      "Trainer: Kitne reps kiye? Main: Saare. Trainer: Saare kitne? Main: Jitne kiye 😂",
      "Gym ka sabse bada jhooth: 'Bas ek aur set' 🏋️",
      "Leg day pe sab ko achanak shaadi, function aur 'thoda sa bukhar' yaad aa jaata hai 😏",
    ],
    mr: [
      "Gym madhla sagla motha khota: 'Fakt ek ajun set' 🏋️",
      "Leg day la sagalyanna achanak lagna, function ani 'thoda taap' aathavto 😏",
    ],
    dev: ["जिम का सबसे बड़ा झूठ: 'बस एक और सेट' 🏋️"],
    mrdev: ["जिममधलं सगळ्यात मोठं खोटं: 'फक्त एक अजून सेट' 🏋️"],
  },
  {
    id: "motivate",
    match: /\b(motivat\w*|inspire|josh|lazy|tired|thak gaya|thaka|aalas|aalsi|kantala|feel like skipping)\b|प्रेरणा|जोश|आलस|थक/i,
    en: [
      "The only bad workout is the one that didn't happen. Go 💪",
      "You don't have to go hard today. You just have to go 🔥",
      "Future {name} is watching. Don't let them down 👀",
    ],
    hi: ["Bas 20 minute ja ke aa {name}, mood khud ban jaayega 💪", "Aalas ko haraana bhi ek workout hai 🔥 Chal utth!"],
    mr: ["Fakt 20 minute jaun ye {name}, mood aapoaap banel 💪", "Aalas la haravna pan ek workout aahe 🔥 Chal uth!"],
    dev: ["बस 20 मिनट जाकर आओ {name}, मूड खुद बन जाएगा 💪"],
    mrdev: ["फक्त 20 मिनिटं जाऊन ये {name}, मूड आपोआप बनेल 💪"],
  },
  {
    id: "whoami",
    match: /\b(who made you|who created you|who built you|kisne banaya|kuni banavla)\b|किसने बनाया|कोणी बनवलं/i,
    en: ["Built by the boss of this group to keep this gang honest about the gym 😎"],
    hi: ["Group ke boss ne banaya, tum logon ko gym bhejne ke liye 😎"],
    mr: ["Group chya boss ne banavla, tumhala gym la pathvayla 😎"],
    dev: ["ग्रुप के बॉस ने बनाया, तुम लोगों को जिम भेजने के लिए 😎"],
    mrdev: ["ग्रुपच्या बॉसने बनवलं, तुम्हाला जिमला पाठवायला 😎"],
  },
];

const UNKNOWN = {
  en: ["Hmm, that one's above my pay grade {name} 😅 I can log gym days, guard streaks, remember stuff, tell jokes and motivate you. Try \"Haste, help\"."],
  hi: ["Yeh mere syllabus mein nahi hai {name} 😅 Main gym log, streak, yaad rakhna, jokes aur motivation kar sakta hoon. \"Haste, help\" bol."],
  mr: ["He maajhya syllabus madhe nahi {name} 😅 Mi gym log, streak, lakshat thevna, jokes ani motivation karu shakto. \"Haste, help\" bol."],
  dev: ["यह मेरे सिलेबस में नहीं है {name} 😅 \"Haste, help\" बोलो, मैं क्या कर सकता हूँ वो बताऊँगा।"],
  mrdev: ["हे माझ्या सिलेबसमध्ये नाही {name} 😅 \"Haste, help\" बोल, मी काय करू शकतो ते सांगतो."],
};

/** Which chit-chat topic is this, if any. */
export function topicOf(text) {
  return TOPICS.find((t) => t.match.test(text))?.id || null;
}

/** A reply for chit-chat (or a friendly "don't know") in the person's style. */
export function smallTalk(text, name) {
  const style = styleOf(text);
  const topic = TOPICS.find((t) => t.match.test(text));
  const lines = topic ? topic[style] || topic.en : UNKNOWN[style];
  return pick(lines).replaceAll("{name}", name);
}
