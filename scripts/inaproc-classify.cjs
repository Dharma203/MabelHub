/**
 * Klasifikasi produk inaproc -> sub kategori MabelHub (category_mappings).
 * Urutan: (1) aturan nama produk, (2) alias kategori inaproc, (3) fallback Others.
 * Kategori inaproc seperti "... Lainnya" berisi produk campuran, jadi nama produk didahulukan.
 * Aturan pertama yang cocok menang; target `null` = paksa Others (bukan sub kategori yang ada).
 */
const G = "GENSET SILENT";

/** Merek Main Product pada nama produk. Samakan dengan MAIN_PRODUCT_NAME di src/lib/roles.ts. */
const MAIN_PRODUCT_NAME = /\b(hde|mabo|mobo)\b/i;

/** [regex pada nama produk (huruf kecil), sub kategori | null] */
const NAME_RULES = [
  // ── bukan produk utama / aksesori: paksa Others sebelum aturan lain bisa salah tangkap
  [/apar\b|apab\b|pemadam api/, null],
  [/^(?:(?!\+|include|\binc\b|dengan|with).)*(bracket|braket)/, null],
  [/layar (proyek|screen)|layar proyeksi|screen proj|projector screen|tripod/, null],
  [/pita |catridge|cartridge|toner|tinta/, null],
  [/\bnvr\b|\bdvr\b/, null],
  [/signature pad/, null],
  [/fingerprint|absensi|access door|biof?ace|rfid/, null],
  [/table hub|replacement/, null],
  [/led processor|display controller|integrated controller|splitter|extender|transmitter|converter|\bsfp\b|htb \d/, null],
  [/connector|rj45|duct kabel|pelindung kabel/, null],
  [/archer t2u|hub adapter/, null],
  [/fortunarack|indorack|server close cabinet|wallmount rack|rackmount indorack|19"? (server )?(cabinet|rack)/, null], // rak server (bukan furnitur RAK, bukan SERVER)
  [/aksesoris genset|material dan aksesoris/, null],
  [/voice recorder|lensa|lens\b|camcorder|action cam|mirrorless|\bgimbal|teleprompter|blimp|tas kamera|lampu studio|godox|monopod|dummy battery/, null],
  [/dji|insta360|\bosmo\b|mavic|drone/, null],
  [/np-f[a-z]\d+/, null],

  [/ink ?tank|ecotank|multifunction|laserjet|\bprinter\b/, "PRINTER"],
  [/magic keyboard/, "KEYBOARD"],
  [/kabel speaker|kabel audio/, "AUDIO CABLE"],
  [/xp.?pen|wacom|graphic tablet|pen display/, "GRAPHIC TABLET"],
  [/galaxy tab|matepad|ipad|surface pro|\btablet\b/, "TABLET"],
  [/lgs\d+/, "SWITCH"],
  [/\bip ptz\b/, "CCTV CAMERA"],

  // ── listrik & daya
  [/genset|generator/, G],
  [/\btravo\b|\btrafo\b|transformator/, "TRANSFORMER"],
  [/panel ats/, "PANEL ATS (AUTOMATIC TRANSFER SWITCH)"],
  [/stabilizer/, "STABILIZER"],
  [/\bups\b/, "UPS (UNINTERRUPTIBLE POWER SUPPLY)"],
  [/power ?bank/, "POWER BANK"],
  [/panel box|electrical panel|cubicel|panel listrik/, "ELECTRICAL PANEL"],

  // ── audio / video
  [/sound system|audio system|audio paging|portable amplifier|baretone max15/, "SOUND SYSTEM"],
  [/speaker portable|portable speaker|professional speaker|\bpas ?pro|srs-xv|turbovoice/, "SPEAKER PORTABLE"],
  [/\bspeaker\b/, "SPEAKER"],
  [/\bmic\b|microphone|mikrofon|ecm-w2|wireless mic/, "MICROPHONE"],
  [/webcam|jete group|conferencecam|conference camera|kamera konferensi|video conference|tracking camera|camera and speakerphone|\baver\b|tenveo|obsbot/, "WEBCAM"],
  [/videotron/, "VIDEOTRON"],
  [/video ?wall/, "VIDEOWALL"],
  [/interactive|\bifp\b|smart ?board|\bops\b/, "INTERACTIVE FLAT PANEL"],
  [/digital signage/, null],
  [/papan tulis kaca|glass ?board/, "GLASSBOARD"],
  [/papan tulis|whiteboard/, null],
  [/smart tv|google tv|android tv|televisi|\btv\b.*(inch|inci)|(inch|inci).*\btv\b/, "SMART TV"],
  [/proyektor|projector/, "PROYEKTOR"],
  [/kabel hdmi|hdmi cable/, "HDMI CABLE"],

  // ── jaringan
  [/access point|(?<![-\w])ap\b/, "ACCESS POINT"],
  [/cctv|ip camera|dome camera|bullet camera/, "CCTV CAMERA"],
  [/kabel lan|kabel utp|\bcat ?[5-7]\b|kabel fo\b/, "NETWORK CABLE"],
  [/\bswitch\b/, "SWITCH"],
  [/\brouter\b/, "ROUTER"],
  [/\bmodem\b/, "MODEM"],
  [/firewall/, "FIREWALL"],
  [/\bserver\b/, "SERVER"],

  // ── komputer & periferal
  [/\baio\b|all.in.one/, "PC AIO (ALL IN ONE)"],
  [/laptop|notebook|macbook|expertbook/, "LAPTOP/NOTEBOOK"],
  [/pc rakit|veriton x\b/, "DESKTOP PC"],
  [/xp.?pen|wacom|graphic tablet|pen display/, "GRAPHIC TABLET"],
    [/keyboard/, "KEYBOARD"],
  [/\bmouse\b/, "MOUSE"],
  [/so-?dimm|ram pc|\bram ddr|memory ddr/, null],
  [/my passport|portable ssd|hdd external|hdd eksternal|ssd external|hard ?(is)?k external|external (hdd|ssd|hard)/, "HARD DRIVE EXTERNAL"],
  [/flash ?drive|flashdisk|memory card|\bmicro ?sd/, "FLASH DRIVE/USB"],
  [/barcode|hf680/, "BARCODE SCANNER"],
  [/\bscanner\b/, "SCANNER"],
  [/printer/, "PRINTER"],

  // ── elektronik rumah tangga
  [/air conditioner|\bac split|split (ac|non|inverter)|\d(?:[.,]\d)? ?pk\b.*(floor standing|standing|split|cassette|ceiling)|floor standing|ceiling cassette/, "AIR CONDITIONER"],
  [/kulkas|refrigerator|freezer/, "REFRIGERATOR"],
  [/mesin cuci|washing machine/, "WASHING MACHINE"],
  [/kipas|\bfan\b/, "ELECTRIC FAN"],
  [/dispenser/, "DISPENSER"],

  // ── meubelair
  [/akrilik|jemuran|tenda|pagar|gorden|karpet/, null],
  [/dumb?bell/, null],
  [/ranjang|tempat tidur/, "TEMPAT TIDUR"],
  [/partisi/, "PARTISI KANTOR"],
  [/meja rapat/, "MEJA RAPAT"], // sebelum KURSI: paket meja rapat + kursi tetap meja rapat
  [/sofa/, "SOFA"],
  [/meja lipat/, "MEJA LIPAT"],
  [/lemari arsip|filing cabinet/, "LEMARI ARSIP"],
  [/rak buku/, "RAK BUKU"],
  [/meja kursi siswa|student set|student desk|meja (belajar|siswa|sekolah)|meja msm 648/, "MEJA BELAJAR"],
  [/kursi.*(kantor|mesh)|kursi (kerja|direktur|manager)|donati kursi manggo/, "KURSI KANTOR"],
  [/kursi/, "KURSI"],
  [/meja (kerja|kantor)/, "MEJA KANTOR"],
  [/\bmeja\b/, "MEJA"],
  [/lemari|loker/, "LEMARI"],
  [/rak (terbuka|besi|pustaka|susun|arsip)/, "RAK"],

  // ── di akhir: kata umum ini bisa muncul sebagai pelengkap furnitur (mis. meja + stop kontak)
  [/surge protector|stop kontak|steker/, null],
];

/** Alias kategori inaproc -> sub kategori (scripts/inaproc-category-alias.json), dipakai bila nama tak cocok. */
function classify(name, inaprocCategory, alias, toKey) {
  const n = String(name || "").toLowerCase();
  for (const [re, sub] of NAME_RULES) {
    if (re.test(n)) return { sub: refine(sub, n), by: "nama" };
  }
  const viaAlias = alias[toKey(inaprocCategory)];
  if (viaAlias) return { sub: refine(viaAlias, n), by: "alias" };
  return { sub: null, by: "fallback" };
}

/** Genset dipecah ke GENSET SILENT / GENSET OPEN; yang tipenya tidak disebut masuk GENSET SILENT. */
function refine(sub, n) {
  if (sub !== G) return sub;
  return /\bopen\b/.test(n) && !/silent/.test(n) ? "GENSET OPEN" : G;
}

module.exports = { classify, NAME_RULES, MAIN_PRODUCT_NAME };
