/**
 * Türkiye 81 il (plaka kodu + resmi ad) ve ilçeleri.
 * Checkout / adres defteri seçim kutuları ile Geliver cityCode eşleşmesi için
 * tek veri kaynağıdır — isimlerin buradaki yazımı standart kabul edilir.
 */
export type TurkeyCity = {
  /** Plaka kodu: "01"–"81" (Geliver cityCode ile aynı). */
  code: string;
  name: string;
  districts: string[];
};

const D = (names: string): string[] => names.split(", ");

export const TURKEY_CITIES: readonly TurkeyCity[] = [
  {
    code: "01",
    name: "Adana",
    districts: D(
      "Aladağ, Ceyhan, Çukurova, Feke, İmamoğlu, Karaisalı, Karataş, Kozan, Pozantı, Saimbeyli, Sarıçam, Seyhan, Tufanbeyli, Yumurtalık, Yüreğir",
    ),
  },
  {
    code: "02",
    name: "Adıyaman",
    districts: D("Besni, Çelikhan, Gerger, Gölbaşı, Kahta, Merkez, Samsat, Sincik, Tut"),
  },
  {
    code: "03",
    name: "Afyonkarahisar",
    districts: D(
      "Başmakçı, Bayat, Bolvadin, Çay, Çobanlar, Dazkırı, Dinar, Emirdağ, Evciler, Hocalar, İhsaniye, İscehisar, Kızılören, Merkez, Sandıklı, Sinanpaşa, Sultandağı, Şuhut",
    ),
  },
  {
    code: "04",
    name: "Ağrı",
    districts: D("Diyadin, Doğubayazıt, Eleşkirt, Hamur, Merkez, Patnos, Taşlıçay, Tutak"),
  },
  {
    code: "05",
    name: "Amasya",
    districts: D("Göynücek, Gümüşhacıköy, Hamamözü, Merkez, Merzifon, Suluova, Taşova"),
  },
  {
    code: "06",
    name: "Ankara",
    districts: D(
      "Akyurt, Altındağ, Ayaş, Bala, Beypazarı, Çamlıdere, Çankaya, Çubuk, Elmadağ, Etimesgut, Evren, Gölbaşı, Güdül, Haymana, Kahramankazan, Kalecik, Keçiören, Kızılcahamam, Mamak, Nallıhan, Polatlı, Pursaklar, Sincan, Şereflikoçhisar, Yenimahalle",
    ),
  },
  {
    code: "07",
    name: "Antalya",
    districts: D(
      "Akseki, Aksu, Alanya, Demre, Döşemealtı, Elmalı, Finike, Gazipaşa, Gündoğmuş, İbradı, Kaş, Kemer, Kepez, Konyaaltı, Korkuteli, Kumluca, Manavgat, Muratpaşa, Serik",
    ),
  },
  {
    code: "08",
    name: "Artvin",
    districts: D("Ardanuç, Arhavi, Borçka, Hopa, Kemalpaşa, Merkez, Murgul, Şavşat, Yusufeli"),
  },
  {
    code: "09",
    name: "Aydın",
    districts: D(
      "Bozdoğan, Buharkent, Çine, Didim, Efeler, Germencik, İncirliova, Karacasu, Karpuzlu, Koçarlı, Köşk, Kuşadası, Kuyucak, Nazilli, Söke, Sultanhisar, Yenipazar",
    ),
  },
  {
    code: "10",
    name: "Balıkesir",
    districts: D(
      "Altıeylül, Ayvalık, Balya, Bandırma, Bigadiç, Burhaniye, Dursunbey, Edremit, Erdek, Gömeç, Gönen, Havran, İvrindi, Karesi, Kepsut, Manyas, Marmara, Savaştepe, Sındırgı, Susurluk",
    ),
  },
  {
    code: "11",
    name: "Bilecik",
    districts: D("Bozüyük, Gölpazarı, İnhisar, Merkez, Osmaneli, Pazaryeri, Söğüt, Yenipazar"),
  },
  {
    code: "12",
    name: "Bingöl",
    districts: D("Adaklı, Genç, Karlıova, Kiğı, Merkez, Solhan, Yayladere, Yedisu"),
  },
  {
    code: "13",
    name: "Bitlis",
    districts: D("Adilcevaz, Ahlat, Güroymak, Hizan, Merkez, Mutki, Tatvan"),
  },
  {
    code: "14",
    name: "Bolu",
    districts: D("Dörtdivan, Gerede, Göynük, Kıbrıscık, Mengen, Merkez, Mudurnu, Seben, Yeniçağa"),
  },
  {
    code: "15",
    name: "Burdur",
    districts: D(
      "Ağlasun, Altınyayla, Bucak, Çavdır, Çeltikçi, Gölhisar, Karamanlı, Kemer, Merkez, Tefenni, Yeşilova",
    ),
  },
  {
    code: "16",
    name: "Bursa",
    districts: D(
      "Büyükorhan, Gemlik, Gürsu, Harmancık, İnegöl, İznik, Karacabey, Keles, Kestel, Mudanya, Mustafakemalpaşa, Nilüfer, Orhaneli, Orhangazi, Osmangazi, Yenişehir, Yıldırım",
    ),
  },
  {
    code: "17",
    name: "Çanakkale",
    districts: D(
      "Ayvacık, Bayramiç, Biga, Bozcaada, Çan, Eceabat, Ezine, Gelibolu, Gökçeada, Lapseki, Merkez, Yenice",
    ),
  },
  {
    code: "18",
    name: "Çankırı",
    districts: D(
      "Atkaracalar, Bayramören, Çerkeş, Eldivan, Ilgaz, Kızılırmak, Korgun, Kurşunlu, Merkez, Orta, Şabanözü, Yapraklı",
    ),
  },
  {
    code: "19",
    name: "Çorum",
    districts: D(
      "Alaca, Bayat, Boğazkale, Dodurga, İskilip, Kargı, Laçin, Mecitözü, Merkez, Oğuzlar, Ortaköy, Osmancık, Sungurlu, Uğurludağ",
    ),
  },
  {
    code: "20",
    name: "Denizli",
    districts: D(
      "Acıpayam, Babadağ, Baklan, Bekilli, Beyağaç, Bozkurt, Buldan, Çal, Çameli, Çardak, Çivril, Güney, Honaz, Kale, Merkezefendi, Pamukkale, Sarayköy, Serinhisar, Tavas",
    ),
  },
  {
    code: "21",
    name: "Diyarbakır",
    districts: D(
      "Bağlar, Bismil, Çermik, Çınar, Çüngüş, Dicle, Eğil, Ergani, Hani, Hazro, Kayapınar, Kocaköy, Kulp, Lice, Silvan, Sur, Yenişehir",
    ),
  },
  {
    code: "22",
    name: "Edirne",
    districts: D("Enez, Havsa, İpsala, Keşan, Lalapaşa, Meriç, Merkez, Süleoğlu, Uzunköprü"),
  },
  {
    code: "23",
    name: "Elazığ",
    districts: D(
      "Ağın, Alacakaya, Arıcak, Baskil, Karakoçan, Keban, Kovancılar, Maden, Merkez, Palu, Sivrice",
    ),
  },
  {
    code: "24",
    name: "Erzincan",
    districts: D("Çayırlı, İliç, Kemah, Kemaliye, Merkez, Otlukbeli, Refahiye, Tercan, Üzümlü"),
  },
  {
    code: "25",
    name: "Erzurum",
    districts: D(
      "Aşkale, Aziziye, Çat, Hınıs, Horasan, İspir, Karaçoban, Karayazı, Köprüköy, Narman, Oltu, Olur, Palandöken, Pasinler, Pazaryolu, Şenkaya, Tekman, Tortum, Uzundere, Yakutiye",
    ),
  },
  {
    code: "26",
    name: "Eskişehir",
    districts: D(
      "Alpu, Beylikova, Çifteler, Günyüzü, Han, İnönü, Mahmudiye, Mihalgazi, Mihalıççık, Odunpazarı, Sarıcakaya, Seyitgazi, Sivrihisar, Tepebaşı",
    ),
  },
  {
    code: "27",
    name: "Gaziantep",
    districts: D(
      "Araban, İslahiye, Karkamış, Nizip, Nurdağı, Oğuzeli, Şahinbey, Şehitkamil, Yavuzeli",
    ),
  },
  {
    code: "28",
    name: "Giresun",
    districts: D(
      "Alucra, Bulancak, Çamoluk, Çanakçı, Dereli, Doğankent, Espiye, Eynesil, Görele, Güce, Keşap, Merkez, Piraziz, Şebinkarahisar, Tirebolu, Yağlıdere",
    ),
  },
  {
    code: "29",
    name: "Gümüşhane",
    districts: D("Kelkit, Köse, Kürtün, Merkez, Şiran, Torul"),
  },
  {
    code: "30",
    name: "Hakkari",
    districts: D("Çukurca, Derecik, Merkez, Şemdinli, Yüksekova"),
  },
  {
    code: "31",
    name: "Hatay",
    districts: D(
      "Altınözü, Antakya, Arsuz, Belen, Defne, Dörtyol, Erzin, Hassa, İskenderun, Kırıkhan, Kumlu, Payas, Reyhanlı, Samandağ, Yayladağı",
    ),
  },
  {
    code: "32",
    name: "Isparta",
    districts: D(
      "Aksu, Atabey, Eğirdir, Gelendost, Gönen, Keçiborlu, Merkez, Senirkent, Sütçüler, Şarkikaraağaç, Uluborlu, Yalvaç, Yenişarbademli",
    ),
  },
  {
    code: "33",
    name: "Mersin",
    districts: D(
      "Akdeniz, Anamur, Aydıncık, Bozyazı, Çamlıyayla, Erdemli, Gülnar, Mezitli, Mut, Silifke, Tarsus, Toroslar, Yenişehir",
    ),
  },
  {
    code: "34",
    name: "İstanbul",
    districts: D(
      "Adalar, Arnavutköy, Ataşehir, Avcılar, Bağcılar, Bahçelievler, Bakırköy, Başakşehir, Bayrampaşa, Beşiktaş, Beykoz, Beylikdüzü, Beyoğlu, Büyükçekmece, Çatalca, Çekmeköy, Esenler, Esenyurt, Eyüpsultan, Fatih, Gaziosmanpaşa, Güngören, Kadıköy, Kağıthane, Kartal, Küçükçekmece, Maltepe, Pendik, Sancaktepe, Sarıyer, Silivri, Sultanbeyli, Sultangazi, Şile, Şişli, Tuzla, Ümraniye, Üsküdar, Zeytinburnu",
    ),
  },
  {
    code: "35",
    name: "İzmir",
    districts: D(
      "Aliağa, Balçova, Bayındır, Bayraklı, Bergama, Beydağ, Bornova, Buca, Çeşme, Çiğli, Dikili, Foça, Gaziemir, Güzelbahçe, Karabağlar, Karaburun, Karşıyaka, Kemalpaşa, Kınık, Kiraz, Konak, Menderes, Menemen, Narlıdere, Ödemiş, Seferihisar, Selçuk, Tire, Torbalı, Urla",
    ),
  },
  {
    code: "36",
    name: "Kars",
    districts: D("Akyaka, Arpaçay, Digor, Kağızman, Merkez, Sarıkamış, Selim, Susuz"),
  },
  {
    code: "37",
    name: "Kastamonu",
    districts: D(
      "Abana, Ağlı, Araç, Azdavay, Bozkurt, Cide, Çatalzeytin, Daday, Devrekani, Doğanyurt, Hanönü, İhsangazi, İnebolu, Küre, Merkez, Pınarbaşı, Seydiler, Şenpazar, Taşköprü, Tosya",
    ),
  },
  {
    code: "38",
    name: "Kayseri",
    districts: D(
      "Akkışla, Bünyan, Develi, Felahiye, Hacılar, İncesu, Kocasinan, Melikgazi, Özvatan, Pınarbaşı, Sarıoğlan, Sarız, Talas, Tomarza, Yahyalı, Yeşilhisar",
    ),
  },
  {
    code: "39",
    name: "Kırklareli",
    districts: D("Babaeski, Demirköy, Kofçaz, Lüleburgaz, Merkez, Pehlivanköy, Pınarhisar, Vize"),
  },
  {
    code: "40",
    name: "Kırşehir",
    districts: D("Akçakent, Akpınar, Boztepe, Çiçekdağı, Kaman, Merkez, Mucur"),
  },
  {
    code: "41",
    name: "Kocaeli",
    districts: D(
      "Başiskele, Çayırova, Darıca, Derince, Dilovası, Gebze, Gölcük, İzmit, Kandıra, Karamürsel, Kartepe, Körfez",
    ),
  },
  {
    code: "42",
    name: "Konya",
    districts: D(
      "Ahırlı, Akören, Akşehir, Altınekin, Beyşehir, Bozkır, Cihanbeyli, Çeltik, Çumra, Derbent, Derebucak, Doğanhisar, Emirgazi, Ereğli, Güneysınır, Hadim, Halkapınar, Hüyük, Ilgın, Kadınhanı, Karapınar, Karatay, Kulu, Meram, Sarayönü, Selçuklu, Seydişehir, Taşkent, Tuzlukçu, Yalıhüyük, Yunak",
    ),
  },
  {
    code: "43",
    name: "Kütahya",
    districts: D(
      "Altıntaş, Aslanapa, Çavdarhisar, Domaniç, Dumlupınar, Emet, Gediz, Hisarcık, Merkez, Pazarlar, Simav, Şaphane, Tavşanlı",
    ),
  },
  {
    code: "44",
    name: "Malatya",
    districts: D(
      "Akçadağ, Arapgir, Arguvan, Battalgazi, Doğanşehir, Doğanyol, Hekimhan, Kale, Kuluncak, Pütürge, Yazıhan, Yeşilyurt",
    ),
  },
  {
    code: "45",
    name: "Manisa",
    districts: D(
      "Ahmetli, Akhisar, Alaşehir, Demirci, Gölmarmara, Gördes, Kırkağaç, Köprübaşı, Kula, Salihli, Sarıgöl, Saruhanlı, Selendi, Soma, Şehzadeler, Turgutlu, Yunusemre",
    ),
  },
  {
    code: "46",
    name: "Kahramanmaraş",
    districts: D(
      "Afşin, Andırın, Çağlayancerit, Dulkadiroğlu, Ekinözü, Elbistan, Göksun, Nurhak, Onikişubat, Pazarcık, Türkoğlu",
    ),
  },
  {
    code: "47",
    name: "Mardin",
    districts: D(
      "Artuklu, Dargeçit, Derik, Kızıltepe, Mazıdağı, Midyat, Nusaybin, Ömerli, Savur, Yeşilli",
    ),
  },
  {
    code: "48",
    name: "Muğla",
    districts: D(
      "Bodrum, Dalaman, Datça, Fethiye, Kavaklıdere, Köyceğiz, Marmaris, Menteşe, Milas, Ortaca, Seydikemer, Ula, Yatağan",
    ),
  },
  { code: "49", name: "Muş", districts: D("Bulanık, Hasköy, Korkut, Malazgirt, Merkez, Varto") },
  {
    code: "50",
    name: "Nevşehir",
    districts: D("Acıgöl, Avanos, Derinkuyu, Gülşehir, Hacıbektaş, Kozaklı, Merkez, Ürgüp"),
  },
  {
    code: "51",
    name: "Niğde",
    districts: D("Altunhisar, Bor, Çamardı, Çiftlik, Merkez, Ulukışla"),
  },
  {
    code: "52",
    name: "Ordu",
    districts: D(
      "Akkuş, Altınordu, Aybastı, Çamaş, Çatalpınar, Çaybaşı, Fatsa, Gölköy, Gülyalı, Gürgentepe, İkizce, Kabadüz, Kabataş, Korgan, Kumru, Mesudiye, Perşembe, Ulubey, Ünye",
    ),
  },
  {
    code: "53",
    name: "Rize",
    districts: D(
      "Ardeşen, Çamlıhemşin, Çayeli, Derepazarı, Fındıklı, Güneysu, Hemşin, İkizdere, İyidere, Kalkandere, Merkez, Pazar",
    ),
  },
  {
    code: "54",
    name: "Sakarya",
    districts: D(
      "Adapazarı, Akyazı, Arifiye, Erenler, Ferizli, Geyve, Hendek, Karapürçek, Karasu, Kaynarca, Kocaali, Pamukova, Sapanca, Serdivan, Söğütlü, Taraklı",
    ),
  },
  {
    code: "55",
    name: "Samsun",
    districts: D(
      "19 Mayıs, Alaçam, Asarcık, Atakum, Ayvacık, Bafra, Canik, Çarşamba, Havza, İlkadım, Kavak, Ladik, Salıpazarı, Tekkeköy, Terme, Vezirköprü, Yakakent",
    ),
  },
  {
    code: "56",
    name: "Siirt",
    districts: D("Baykan, Eruh, Kurtalan, Merkez, Pervari, Şirvan, Tillo"),
  },
  {
    code: "57",
    name: "Sinop",
    districts: D("Ayancık, Boyabat, Dikmen, Durağan, Erfelek, Gerze, Merkez, Saraydüzü, Türkeli"),
  },
  {
    code: "58",
    name: "Sivas",
    districts: D(
      "Akıncılar, Altınyayla, Divriği, Doğanşar, Gemerek, Gölova, Gürün, Hafik, İmranlı, Kangal, Koyulhisar, Merkez, Suşehri, Şarkışla, Ulaş, Yıldızeli, Zara",
    ),
  },
  {
    code: "59",
    name: "Tekirdağ",
    districts: D(
      "Çerkezköy, Çorlu, Ergene, Hayrabolu, Kapaklı, Malkara, Marmaraereğlisi, Muratlı, Saray, Süleymanpaşa, Şarköy",
    ),
  },
  {
    code: "60",
    name: "Tokat",
    districts: D(
      "Almus, Artova, Başçiftlik, Erbaa, Merkez, Niksar, Pazar, Reşadiye, Sulusaray, Turhal, Yeşilyurt, Zile",
    ),
  },
  {
    code: "61",
    name: "Trabzon",
    districts: D(
      "Akçaabat, Araklı, Arsin, Beşikdüzü, Çarşıbaşı, Çaykara, Dernekpazarı, Düzköy, Hayrat, Köprübaşı, Maçka, Of, Ortahisar, Sürmene, Şalpazarı, Tonya, Vakfıkebir, Yomra",
    ),
  },
  {
    code: "62",
    name: "Tunceli",
    districts: D("Çemişgezek, Hozat, Mazgirt, Merkez, Nazımiye, Ovacık, Pertek, Pülümür"),
  },
  {
    code: "63",
    name: "Şanlıurfa",
    districts: D(
      "Akçakale, Birecik, Bozova, Ceylanpınar, Eyyübiye, Halfeti, Haliliye, Harran, Hilvan, Karaköprü, Siverek, Suruç, Viranşehir",
    ),
  },
  { code: "64", name: "Uşak", districts: D("Banaz, Eşme, Karahallı, Merkez, Sivaslı, Ulubey") },
  {
    code: "65",
    name: "Van",
    districts: D(
      "Bahçesaray, Başkale, Çaldıran, Çatak, Edremit, Erciş, Gevaş, Gürpınar, İpekyolu, Muradiye, Özalp, Saray, Tuşba",
    ),
  },
  {
    code: "66",
    name: "Yozgat",
    districts: D(
      "Akdağmadeni, Aydıncık, Boğazlıyan, Çandır, Çayıralan, Çekerek, Kadışehri, Merkez, Saraykent, Sarıkaya, Sorgun, Şefaatli, Yenifakılı, Yerköy",
    ),
  },
  {
    code: "67",
    name: "Zonguldak",
    districts: D("Alaplı, Çaycuma, Devrek, Ereğli, Gökçebey, Kilimli, Kozlu, Merkez"),
  },
  {
    code: "68",
    name: "Aksaray",
    districts: D("Ağaçören, Eskil, Gülağaç, Güzelyurt, Merkez, Ortaköy, Sarıyahşi, Sultanhanı"),
  },
  { code: "69", name: "Bayburt", districts: D("Aydıntepe, Demirözü, Merkez") },
  {
    code: "70",
    name: "Karaman",
    districts: D("Ayrancı, Başyayla, Ermenek, Kazımkarabekir, Merkez, Sarıveliler"),
  },
  {
    code: "71",
    name: "Kırıkkale",
    districts: D(
      "Bahşılı, Balışeyh, Çelebi, Delice, Karakeçili, Keskin, Merkez, Sulakyurt, Yahşihan",
    ),
  },
  {
    code: "72",
    name: "Batman",
    districts: D("Beşiri, Gercüş, Hasankeyf, Kozluk, Merkez, Sason"),
  },
  {
    code: "73",
    name: "Şırnak",
    districts: D("Beytüşşebap, Cizre, Güçlükonak, İdil, Merkez, Silopi, Uludere"),
  },
  { code: "74", name: "Bartın", districts: D("Amasra, Kurucaşile, Merkez, Ulus") },
  { code: "75", name: "Ardahan", districts: D("Çıldır, Damal, Göle, Hanak, Merkez, Posof") },
  { code: "76", name: "Iğdır", districts: D("Aralık, Karakoyunlu, Merkez, Tuzluca") },
  {
    code: "77",
    name: "Yalova",
    districts: D("Altınova, Armutlu, Çınarcık, Çiftlikköy, Merkez, Termal"),
  },
  {
    code: "78",
    name: "Karabük",
    districts: D("Eflani, Eskipazar, Merkez, Ovacık, Safranbolu, Yenice"),
  },
  {
    code: "79",
    name: "Kilis",
    districts: D("Elbeyli, Merkez, Musabeyli, Polateli"),
  },
  {
    code: "80",
    name: "Osmaniye",
    districts: D("Bahçe, Düziçi, Hasanbeyli, Kadirli, Merkez, Sumbas, Toprakkale"),
  },
  {
    code: "81",
    name: "Düzce",
    districts: D("Akçakoca, Cumayeri, Çilimli, Gölyaka, Gümüşova, Kaynaşlı, Merkez, Yığılca"),
  },
];

const CITY_LOOKUP: ReadonlyMap<string, TurkeyCity> = new Map(TURKEY_CITIES.map((c) => [c.name, c]));

/** İl adına göre il kaydını döndürür (tam eşleşme). */
export function getCityByName(name: string): TurkeyCity | undefined {
  return CITY_LOOKUP.get(name.trim());
}

/** İl adına göre ilçe listesini döndürür; il bulunamazsa boş dizi. */
export function districtsOf(cityName: string): readonly string[] {
  return getCityByName(cityName)?.districts ?? [];
}

/** Eski kayıtlardaki "İlçe / İl" metnini ayrıştırır; format yoksa il boş döner. */
export function parseCityDistrict(text: string): { city: string; district: string } {
  const parts = text
    .split("/")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    const city = parts[parts.length - 1]!;
    const district = parts[0]!;
    return { city: getCityByName(city) ? city : "", district };
  }
  const single = parts[0] ?? "";
  return { city: getCityByName(single) ? single : "", district: "" };
}
