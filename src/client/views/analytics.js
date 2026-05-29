/**
 * ARCHANGEL — ORACLE View
 * Analytics Engine — interactive map, worldfactbook indicators,
 * most wanted intelligence, and collapsible UNODC crime data sections.
 *
 *  interactive map with satellite toggle,
 * worldfactbook.io "World" / country indicator panel, collapsible crime sections.
 */

import { getWanted, normaliseWanted }                              from '../services/fbi.js';
import { getRedNotices, getYellowNotices, getUNNotices,
         normaliseNotice, getInterpolNationality }                 from '../services/interpol.js';
import { getCrimeStats, getDrugStats, getTraffickingStats, getUnodcRegions, getDrugPrevalenceNational } from '../services/crime-data.js';
import { scramble }                                                from '../components/scramble.js';
import { countUp }                                                 from '../components/sequencer.js';
import { GeoGrid }                                                 from 'geogrid-maplibre-gl';
import 'geogrid-maplibre-gl/dist/geogrid.css';

// ── D3 lazy loader ────────────────────────────────────────────

let _d3 = null;
async function d3() {
  if (_d3) return _d3;
  _d3 = await import('https://cdn.jsdelivr.net/npm/d3@7/+esm');
  return _d3;
}

// ── Colour palette ────────────────────────────────────────────

const CYAN    = '#00dbe9';
const GREEN   = '#2ff801';
const RED     = '#c0002b';
const MUTED   = '#4a5568';
const PALETTE = [CYAN, GREEN, '#f0a500', RED, '#a855f7', '#0ea5e9', '#f472b6'];

// ── ISO2 → worldfactbook slug map ─────────────────────────────

const ISO2_TO_WF_SLUG = {
  'AF':'afghanistan','AL':'albania','DZ':'algeria','AO':'angola','AR':'argentina',
  'AM':'armenia','AU':'australia','AT':'austria','AZ':'azerbaijan','BH':'bahrain',
  'BD':'bangladesh','BY':'belarus','BE':'belgium','BZ':'belize','BJ':'benin',
  'BO':'bolivia','BA':'bosnia-and-herzegovina','BW':'botswana','BR':'brazil',
  'BN':'brunei','BG':'bulgaria','BF':'burkina-faso','BI':'burundi','CV':'cape-verde',
  'KH':'cambodia','CM':'cameroon','CA':'canada','CF':'central-african-republic',
  'TD':'chad','CL':'chile','CN':'china','CO':'colombia','CG':'republic-of-the-congo',
  'CD':'dr-congo','CR':'costa-rica','CI':'ivory-coast',
  'HR':'croatia','CU':'cuba','CY':'cyprus','CZ':'czechia','DK':'denmark',
  'DJ':'djibouti','DO':'dominican-republic','EC':'ecuador','EG':'egypt',
  'SV':'el-salvador','GQ':'equatorial-guinea','ER':'eritrea','EE':'estonia',
  'ET':'ethiopia','FJ':'fiji','FI':'finland','FR':'france','GA':'gabon',
  'GM':'gambia','GE':'georgia','DE':'germany','GH':'ghana','GR':'greece',
  'GT':'guatemala','GN':'guinea','GY':'guyana','HT':'haiti','HN':'honduras',
  'HU':'hungary','IS':'iceland','IN':'india','ID':'indonesia','IR':'iran',
  'IQ':'iraq','IE':'ireland','IL':'israel','IT':'italy','JM':'jamaica',
  'JP':'japan','JO':'jordan','KZ':'kazakhstan','KE':'kenya','KP':'north-korea',
  'KR':'south-korea','KW':'kuwait','KG':'kyrgyzstan','LA':'laos','LV':'latvia',
  'LB':'lebanon','LS':'lesotho','LR':'liberia','LY':'libya','LI':'liechtenstein',
  'LT':'lithuania','LU':'luxembourg','MG':'madagascar','MW':'malawi','MY':'malaysia',
  'MV':'maldives','ML':'mali','MT':'malta','MR':'mauritania','MU':'mauritius',
  'MX':'mexico','MD':'moldova','MC':'monaco','MN':'mongolia','ME':'montenegro',
  'MA':'morocco','MZ':'mozambique','MM':'myanmar','NA':'namibia','NP':'nepal',
  'NL':'netherlands','NZ':'new-zealand','NI':'nicaragua','NE':'niger','NG':'nigeria',
  'MK':'north-macedonia','NO':'norway','OM':'oman','PK':'pakistan','PA':'panama',
  'PG':'papua-new-guinea','PY':'paraguay','PE':'peru','PH':'philippines',
  'PL':'poland','PT':'portugal','QA':'qatar','RO':'romania','RU':'russia',
  'RW':'rwanda','SA':'saudi-arabia','SN':'senegal','RS':'serbia','SL':'sierra-leone',
  'SG':'singapore','SK':'slovakia','SI':'slovenia','SO':'somalia','ZA':'south-africa',
  'SS':'south-sudan','ES':'spain','LK':'sri-lanka','SD':'sudan','SR':'suriname',
  'SE':'sweden','CH':'switzerland','SY':'syria','TW':'taiwan','TJ':'tajikistan',
  'TZ':'tanzania','TH':'thailand','TL':'timor-leste','TG':'togo',
  'TT':'trinidad-and-tobago','TN':'tunisia','TR':'turkey','TM':'turkmenistan',
  'UG':'uganda','UA':'ukraine','AE':'united-arab-emirates','GB':'united-kingdom',
  'US':'united-states','UY':'uruguay','UZ':'uzbekistan','VE':'venezuela',
  'VN':'vietnam','YE':'yemen','ZM':'zambia','ZW':'zimbabwe',
  'XK':'kosovo','HK':'hong-kong','PS':'west-bank','SC':'seychelles',
};

// ── FBI nationality → ISO2 mapping ─────────────────────────────────────────
// FBI uses adjective nationality names (e.g. "American" → "US").
// Compound values like "Dual American and Russian" are resolved word-by-word.
const FBI_NAT_TO_ISO2 = {
  'american':       'US', 'united states':  'US',
  'argentinian':    'AR', 'armenian':       'AM',
  'australian':     'AU', 'bangladeshi':    'BD',
  'brazilian':      'BR', 'british':        'GB',
  'cambodian':      'KH', 'canadian':       'CA',
  'chinese':        'CN', 'colombian':      'CO',
  'congolese':      'CD', 'cuban':          'CU',
  'dominican':      'DO', 'ecuadoran':      'EC',
  'ecuadorian':     'EC', 'egyptian':       'EG',
  'filipina':       'PH', 'filipino':       'PH',
  'german':         'DE', 'ghanaian':       'GH',
  'guatemalan':     'GT', 'haitian':        'HT',
  'honduran':       'HN', 'indian':         'IN',
  'iranian':        'IR', 'iraqi':          'IQ',
  'israeli':        'IL', 'jamaican':       'JM',
  'jordanian':      'JO', 'korean':         'KR',
  'laotian':        'LA', 'latvian':        'LV',
  'lebanese':       'LB', 'mexican':        'MX',
  'moroccan':       'MA', 'nigerian':       'NG',
  'nigerien':       'NE', 'north korean':   'KP',
  'omani':          'OM', 'pakistani':      'PK',
  'palestinian':    'PS', 'russian':        'RU',
  'salvadoran':     'SV', 'saudi arabian':  'SA',
  'seychellois':    'SC', 'singaporean':    'SG',
  'spanish':        'ES', 'swedish':        'SE',
  'swiss':          'CH', 'syrian':         'SY',
  'turkish':        'TR', 'ukrainian':      'UA',
  'venezuelan':     'VE', 'vietnamese':     'VN',
};

/**
 * Returns the primary ISO2 code for a given FBI nationality string,
 * or null for unknown/unmapped values.
 * Handles compound strings like "Dual American and Russian" → 'US'
 * and "Syrian, United States" → 'SY'.
 */
function fbiNatToIso2(natStr) {
  if (!natStr) return null;
  const lc = natStr.trim().toLowerCase();
  if (lc === 'unknown') return null;
  // Direct lookup first (handles multi-word keys like 'north korean')
  if (FBI_NAT_TO_ISO2[lc]) return FBI_NAT_TO_ISO2[lc];
  // Compound: check two-word phrases first, then single words
  for (const [key, code] of Object.entries(FBI_NAT_TO_ISO2)) {
    if (key.includes(' ') && lc.includes(key)) return code;
  }
  const words = lc.split(/[\s,]+/);
  for (const w of words) {
    if (FBI_NAT_TO_ISO2[w]) return FBI_NAT_TO_ISO2[w];
  }
  return null;
}

/**
 * Returns all ISO2 codes embedded in a compound FBI nationality string.
 * E.g. "Dual American and Russian" → ['US', 'RU'].
 */
function fbiNatAllIso2(natStr) {
  if (!natStr) return [];
  const lc = natStr.trim().toLowerCase();
  if (lc === 'unknown') return [];
  if (FBI_NAT_TO_ISO2[lc]) return [FBI_NAT_TO_ISO2[lc]];
  const codes = new Set();
  for (const [key, code] of Object.entries(FBI_NAT_TO_ISO2)) {
    if (key.includes(' ') && lc.includes(key)) codes.add(code);
  }
  const words = lc.split(/[\s,]+/);
  for (const w of words) {
    if (FBI_NAT_TO_ISO2[w]) codes.add(FBI_NAT_TO_ISO2[w]);
  }
  return [...codes];
}

// ── ISO3 → ISO2 + Country list (UNODC) ───────────────────────

// Stored on first world ('xx') fetch; used for country comparison column
let worldIndicators = null;
let worldHomicideData = null;

const ISO3_TO_ISO2 = {
  'AFG':'AF','ALB':'AL','DZA':'DZ','ASM':'AS','AND':'AD','AGO':'AO','AIA':'AI',
  'ATG':'AG','ARG':'AR','ARM':'AM','ABW':'AW','AUS':'AU','AUT':'AT','AZE':'AZ',
  'BHS':'BS','BHR':'BH','BGD':'BD','BRB':'BB','BLR':'BY','BEL':'BE','BLZ':'BZ',
  'BEN':'BJ','BMU':'BM','BTN':'BT','BOL':'BO','BIH':'BA','BWA':'BW','BRA':'BR',
  'VGB':'VG','BRN':'BN','BGR':'BG','BFA':'BF','BDI':'BI','CPV':'CV','KHM':'KH',
  'CMR':'CM','CAN':'CA','CYM':'KY','CAF':'CF','TCD':'TD','CHL':'CL','CHN':'CN',
  'HKG':'HK','MAC':'MO','TWN':'TW','COL':'CO','COM':'KM','COG':'CG','COK':'CK',
  'CRI':'CR','CIV':'CI','HRV':'HR','CUB':'CU','CUW':'CW','CYP':'CY','CZE':'CZ',
  'PRK':'KP','COD':'CD','DNK':'DK','DJI':'DJ','DMA':'DM','DOM':'DO','ECU':'EC',
  'EGY':'EG','SLV':'SV','GNQ':'GQ','ERI':'ER','EST':'EE','SWZ':'SZ','ETH':'ET',
  'FLK':'FK','FJI':'FJ','FIN':'FI','FRA':'FR','GAB':'GA','GMB':'GM','GEO':'GE',
  'DEU':'DE','GHA':'GH','GIB':'GI','GRC':'GR','GRL':'GL','GRD':'GD','GTM':'GT',
  'GIN':'GN','GNB':'GW','GUY':'GY','HTI':'HT','HND':'HN','HUN':'HU','ISL':'IS',
  'IND':'IN','IDN':'ID','IRN':'IR','IRQ':'IQ','IRL':'IE','ISR':'IL','ITA':'IT',
  'JAM':'JM','JPN':'JP','JOR':'JO','KAZ':'KZ','KEN':'KE','KIR':'KI','KOR':'KR',
  'KWT':'KW','KGZ':'KG','LAO':'LA','LVA':'LV','LBN':'LB','LSO':'LS','LBR':'LR',
  'LBY':'LY','LIE':'LI','LTU':'LT','LUX':'LU','MDG':'MG','MWI':'MW','MYS':'MY',
  'MDV':'MV','MLI':'ML','MLT':'MT','MHL':'MH','MRT':'MR','MUS':'MU','MEX':'MX',
  'FSM':'FM','MDA':'MD','MCO':'MC','MNG':'MN','MNE':'ME','MSR':'MS','MAR':'MA',
  'MOZ':'MZ','MMR':'MM','NAM':'NA','NRU':'NR','NPL':'NP','NLD':'NL','NZL':'NZ',
  'NIC':'NI','NER':'NE','NGA':'NG','MKD':'MK','NOR':'NO','OMN':'OM','PAK':'PK',
  'PLW':'PW','PAN':'PA','PNG':'PG','PRY':'PY','PER':'PE','PHL':'PH','POL':'PL',
  'PRT':'PT','PRI':'PR','QAT':'QA','ROU':'RO','RUS':'RU','RWA':'RW','KNA':'KN',
  'LCA':'LC','VCT':'VC','WSM':'WS','SMR':'SM','STP':'ST','SAU':'SA','SEN':'SN',
  'SRB':'RS','SYC':'SC','SLE':'SL','SGP':'SG','SVK':'SK','SVN':'SI','SLB':'SB',
  'SOM':'SO','ZAF':'ZA','SSD':'SS','ESP':'ES','LKA':'LK','SDN':'SD','SUR':'SR',
  'SWE':'SE','CHE':'CH','SYR':'SY','TJK':'TJ','TZA':'TZ','THA':'TH','TLS':'TL',
  'TGO':'TG','TON':'TO','TTO':'TT','TUN':'TN','TUR':'TR','TKM':'TM','TUV':'TV',
  'UGA':'UG','UKR':'UA','ARE':'AE','GBR':'GB','USA':'US','URY':'UY','UZB':'UZ',
  'VUT':'VU','VEN':'VE','VNM':'VN','YEM':'YE','ZMB':'ZM','ZWE':'ZW','VAT':'VA',
  'GGY':'GG','JEY':'JE','IMN':'IM','GUF':'GF','PYF':'PF','NCL':'NC','MTQ':'MQ',
  'GLP':'GP','REU':'RE','MYT':'YT','SPM':'PM','WLF':'WF','GUM':'GU','MNP':'MP',
  'XKX':'XK','PSE':'PS',
};

// Alphabetically sorted country list for the Oracle dropdown.
// Entries: [iso3, displayName, iso2]
const COUNTRY_LIST = [
  ['AFG','Afghanistan','AF'],['ALB','Albania','AL'],['DZA','Algeria','DZ'],
  ['AGO','Angola','AO'],['ATG','Antigua and Barbuda','AG'],['ARG','Argentina','AR'],
  ['ARM','Armenia','AM'],['AUS','Australia','AU'],['AUT','Austria','AT'],
  ['AZE','Azerbaijan','AZ'],['BHS','Bahamas','BS'],['BHR','Bahrain','BH'],
  ['BGD','Bangladesh','BD'],['BRB','Barbados','BB'],['BLR','Belarus','BY'],
  ['BEL','Belgium','BE'],['BLZ','Belize','BZ'],['BEN','Benin','BJ'],
  ['BTN','Bhutan','BT'],['BOL','Bolivia','BO'],['BIH','Bosnia and Herzegovina','BA'],
  ['BWA','Botswana','BW'],['BRA','Brazil','BR'],['BRN','Brunei Darussalam','BN'],
  ['BGR','Bulgaria','BG'],['BFA','Burkina Faso','BF'],['BDI','Burundi','BI'],
  ['KHM','Cambodia','KH'],['CMR','Cameroon','CM'],['CAN','Canada','CA'],
  ['CPV','Cape Verde','CV'],['CAF','Central African Republic','CF'],['TCD','Chad','TD'],
  ['CHL','Chile','CL'],['CHN','China','CN'],['COL','Colombia','CO'],
  ['COM','Comoros','KM'],['COG','Congo','CG'],['CRI','Costa Rica','CR'],
  ['HRV','Croatia','HR'],['CUB','Cuba','CU'],['CYP','Cyprus','CY'],
  ['CZE','Czechia','CZ'],['DNK','Denmark','DK'],['DJI','Djibouti','DJ'],
  ['DMA','Dominica','DM'],['DOM','Dominican Republic','DO'],['COD','DR Congo','CD'],
  ['ECU','Ecuador','EC'],['EGY','Egypt','EG'],['SLV','El Salvador','SV'],
  ['GNQ','Equatorial Guinea','GQ'],['ERI','Eritrea','ER'],['EST','Estonia','EE'],
  ['SWZ','Eswatini','SZ'],['ETH','Ethiopia','ET'],['FJI','Fiji','FJ'],
  ['FIN','Finland','FI'],['FRA','France','FR'],['GAB','Gabon','GA'],
  ['GMB','Gambia','GM'],['GEO','Georgia','GE'],['DEU','Germany','DE'],
  ['GHA','Ghana','GH'],['GRC','Greece','GR'],['GRD','Grenada','GD'],
  ['GTM','Guatemala','GT'],['GIN','Guinea','GN'],['GNB','Guinea-Bissau','GW'],
  ['GUY','Guyana','GY'],['HTI','Haiti','HT'],['HND','Honduras','HN'],
  ['HKG','Hong Kong','HK'],['HUN','Hungary','HU'],['ISL','Iceland','IS'],
  ['IND','India','IN'],['IDN','Indonesia','ID'],['IRN','Iran','IR'],
  ['IRQ','Iraq','IQ'],['IRL','Ireland','IE'],['ISR','Israel','IL'],
  ['ITA','Italy','IT'],['JAM','Jamaica','JM'],['JPN','Japan','JP'],
  ['JOR','Jordan','JO'],['KAZ','Kazakhstan','KZ'],['KEN','Kenya','KE'],
  ['KIR','Kiribati','KI'],['XKX','Kosovo','XK'],['KWT','Kuwait','KW'],
  ['KGZ','Kyrgyzstan','KG'],['LAO','Lao PDR','LA'],['LVA','Latvia','LV'],
  ['LBN','Lebanon','LB'],['LSO','Lesotho','LS'],['LBR','Liberia','LR'],
  ['LBY','Libya','LY'],['LIE','Liechtenstein','LI'],['LTU','Lithuania','LT'],
  ['LUX','Luxembourg','LU'],['MDG','Madagascar','MG'],['MWI','Malawi','MW'],
  ['MYS','Malaysia','MY'],['MDV','Maldives','MV'],['MLI','Mali','ML'],
  ['MLT','Malta','MT'],['MHL','Marshall Islands','MH'],['MRT','Mauritania','MR'],
  ['MUS','Mauritius','MU'],['MEX','Mexico','MX'],['FSM','Micronesia','FM'],
  ['MDA','Moldova','MD'],['MCO','Monaco','MC'],['MNG','Mongolia','MN'],
  ['MNE','Montenegro','ME'],['MAR','Morocco','MA'],['MOZ','Mozambique','MZ'],
  ['MMR','Myanmar','MM'],['NAM','Namibia','NA'],['NRU','Nauru','NR'],
  ['NPL','Nepal','NP'],['NLD','Netherlands','NL'],['NZL','New Zealand','NZ'],
  ['NIC','Nicaragua','NI'],['NER','Niger','NE'],['NGA','Nigeria','NG'],
  ['MKD','North Macedonia','MK'],['NOR','Norway','NO'],['OMN','Oman','OM'],
  ['PAK','Pakistan','PK'],['PLW','Palau','PW'],['PSE','Palestine','PS'],['PAN','Panama','PA'],
  ['PNG','Papua New Guinea','PG'],['PRY','Paraguay','PY'],['PER','Peru','PE'],
  ['PHL','Philippines','PH'],['POL','Poland','PL'],['PRT','Portugal','PT'],
  ['QAT','Qatar','QA'],['ROU','Romania','RO'],['RUS','Russia','RU'],
  ['RWA','Rwanda','RW'],['KNA','Saint Kitts and Nevis','KN'],['LCA','Saint Lucia','LC'],
  ['VCT','Saint Vincent and the Grenadines','VC'],['WSM','Samoa','WS'],['SMR','San Marino','SM'],
  ['STP','Sao Tome and Principe','ST'],['SAU','Saudi Arabia','SA'],['SEN','Senegal','SN'],
  ['SRB','Serbia','RS'],['SYC','Seychelles','SC'],['SLE','Sierra Leone','SL'],
  ['SGP','Singapore','SG'],['SVK','Slovakia','SK'],['SVN','Slovenia','SI'],
  ['SLB','Solomon Islands','SB'],['SOM','Somalia','SO'],['ZAF','South Africa','ZA'],
  ['KOR','South Korea','KR'],['SSD','South Sudan','SS'],['ESP','Spain','ES'],
  ['LKA','Sri Lanka','LK'],['SDN','Sudan','SD'],['SUR','Suriname','SR'],
  ['SWE','Sweden','SE'],['CHE','Switzerland','CH'],['SYR','Syria','SY'],
  ['TWN','Taiwan','TW'],['TJK','Tajikistan','TJ'],['TZA','Tanzania','TZ'],
  ['THA','Thailand','TH'],['TLS','Timor-Leste','TL'],['TGO','Togo','TG'],
  ['TON','Tonga','TO'],['TTO','Trinidad and Tobago','TT'],['TUN','Tunisia','TN'],
  ['TUR','Turkey','TR'],['TKM','Turkmenistan','TM'],['TUV','Tuvalu','TV'],
  ['UGA','Uganda','UG'],['UKR','Ukraine','UA'],['ARE','United Arab Emirates','AE'],
  ['GBR','United Kingdom','GB'],['USA','United States','US'],['URY','Uruguay','UY'],
  ['UZB','Uzbekistan','UZ'],['VUT','Vanuatu','VU'],['VEN','Venezuela','VE'],
  ['VNM','Viet Nam','VN'],['YEM','Yemen','YE'],['ZMB','Zambia','ZM'],
  ['ZWE','Zimbabwe','ZW']
];

// Country centroids from Google's dataset (ISO2 → [lng, lat]).
// Used for DOM marker placement — no network/querySourceFeatures dependency.
const ORACLE_CENTROIDS = {
  'AD':[1.601554,42.546245],'AE':[53.847818,23.424076],'AF':[67.709953,33.93911],
  'AG':[-61.796428,17.060816],'AI':[-63.068615,18.220554],'AL':[20.168331,41.153332],
  'AM':[45.038189,40.069099],'AN':[-69.060087,12.226079],'AO':[17.873887,-11.202692],
  'AQ':[-0.071389,-75.250973],'AR':[-63.616672,-38.416097],'AS':[-170.132217,-14.270972],
  'AT':[14.550072,47.516231],'AU':[133.775136,-25.274398],'AW':[-69.968338,12.52111],
  'AZ':[47.576927,40.143105],'BA':[17.679076,43.915886],'BB':[-59.543198,13.193887],
  'BD':[90.356331,23.684994],'BE':[4.469936,50.503887],'BF':[-1.561593,12.238333],
  'BG':[25.48583,42.733883],'BH':[50.637772,25.930414],'BI':[29.918886,-3.373056],
  'BJ':[2.315834,9.30769],'BM':[-64.75737,32.321384],'BN':[114.727669,4.535277],
  'BO':[-63.588653,-16.290154],'BR':[-51.92528,-14.235004],'BS':[-77.39628,25.03428],
  'BT':[90.433601,27.514162],'BV':[3.413194,-54.423199],'BW':[24.684866,-22.328474],
  'BY':[27.953389,53.709807],'BZ':[-88.49765,17.189877],'CA':[-106.346771,56.130366],
  'CC':[96.870956,-12.164165],'CD':[21.758664,-4.038333],'CF':[20.939444,6.611111],
  'CG':[15.827659,-0.228021],'CH':[8.227512,46.818188],'CI':[-5.54708,7.539989],
  'CK':[-159.777671,-21.236736],'CL':[-71.542969,-35.675147],'CM':[12.354722,7.369722],
  'CN':[104.195397,35.86166],'CO':[-74.297333,4.570868],'CR':[-83.753428,9.748917],
  'CU':[-77.781167,21.521757],'CV':[-24.013197,16.002082],'CX':[105.690449,-10.447525],
  'CY':[33.429859,35.126413],'CZ':[15.472962,49.817492],'DE':[10.451526,51.165691],
  'DJ':[42.590275,11.825138],'DK':[9.501785,56.26392],'DM':[-61.370976,15.414999],
  'DO':[-70.162651,18.735693],'DZ':[1.659626,28.033886],'EC':[-78.183406,-1.831239],
  'EE':[25.013607,58.595272],'EG':[30.802498,26.820553],'EH':[-12.885834,24.215527],
  'ER':[39.782334,15.179384],'ES':[-3.74922,40.463667],'ET':[40.489673,9.145],
  'FI':[25.748151,61.92411],'FJ':[179.414413,-16.578193],'FK':[-59.523613,-51.796253],
  'FM':[150.550812,7.425554],'FO':[-6.911806,61.892635],'FR':[2.213749,46.227638],
  'GA':[11.609444,-0.803689],'GB':[-3.435973,55.378051],'GD':[-61.604171,12.262776],
  'GE':[43.356892,42.315407],'GF':[-53.125782,3.933889],'GG':[-2.585278,49.465691],
  'GH':[-1.023194,7.946527],'GI':[-5.345374,36.137741],'GL':[-42.604303,71.706936],
  'GM':[-15.310139,13.443182],'GN':[-9.696645,9.945587],'GP':[-62.067641,16.995971],
  'GQ':[10.267895,1.650801],'GR':[21.824312,39.074208],'GS':[-36.587909,-54.429579],
  'GT':[-90.230759,15.783471],'GU':[144.793731,13.444304],'GW':[-15.180413,11.803749],
  'GY':[-58.93018,4.860416],'GZ':[34.308825,31.354676],'HK':[114.109497,22.396428],
  'HM':[73.504158,-53.08181],'HN':[-86.241905,15.199999],'HR':[15.2,45.1],
  'HT':[-72.285215,18.971187],'HU':[19.503304,47.162494],'ID':[113.921327,-0.789275],
  'IE':[-8.24389,53.41291],'IL':[34.851612,31.046051],'IM':[-4.548056,54.236107],
  'IN':[78.96288,20.593684],'IO':[71.876519,-6.343194],'IQ':[43.679291,33.223191],
  'IR':[53.688046,32.427908],'IS':[-19.020835,64.963051],'IT':[12.56738,41.87194],
  'JE':[-2.13125,49.214439],'JM':[-77.297508,18.109581],'JO':[36.238414,30.585164],
  'JP':[138.252924,36.204824],'KE':[37.906193,-0.023559],'KG':[74.766098,41.20438],
  'KH':[104.990963,12.565679],'KI':[-168.734039,-3.370417],'KM':[43.872219,-11.875001],
  'KN':[-62.782998,17.357822],'KP':[127.510093,40.339852],'KR':[127.766922,35.907757],
  'KW':[47.481766,29.31166],'KY':[-80.566956,19.513469],'KZ':[66.923684,48.019573],
  'LA':[102.495496,19.85627],'LB':[35.862285,33.854721],'LC':[-60.978893,13.909444],
  'LI':[9.555373,47.166],'LK':[80.771797,7.873054],'LR':[-9.429499,6.428055],
  'LS':[28.233608,-29.609988],'LT':[23.881275,55.169438],'LU':[6.129583,49.815273],
  'LV':[24.603189,56.879635],'LY':[17.228331,26.3351],'MA':[-7.09262,31.791702],
  'MC':[7.412841,43.750298],'MD':[28.369885,47.411631],'ME':[19.37439,42.708678],
  'MG':[46.869107,-18.766947],'MH':[171.184478,7.131474],'MK':[21.745275,41.608635],
  'ML':[-3.996166,17.570692],'MM':[95.956223,21.913965],'MN':[103.846656,46.862496],
  'MO':[113.543873,22.198745],'MP':[145.38469,17.33083],'MQ':[-61.024174,14.641528],
  'MR':[-10.940835,21.00789],'MS':[-62.187366,16.742498],'MT':[14.375416,35.937496],
  'MU':[57.552152,-20.348404],'MV':[73.22068,3.202778],'MW':[34.301525,-13.254308],
  'MX':[-102.552784,23.634501],'MY':[101.975766,4.210484],'MZ':[35.529562,-18.665695],
  'NA':[18.49041,-22.95764],'NC':[165.618042,-20.904305],'NE':[8.081666,17.607789],
  'NF':[167.954712,-29.040835],'NG':[8.675277,9.081999],'NI':[-85.207229,12.865416],
  'NL':[5.291266,52.132633],'NO':[8.468946,60.472024],'NP':[84.124008,28.394857],
  'NR':[166.931503,-0.522778],'NU':[-169.867233,-19.054445],'NZ':[174.885971,-40.900557],
  'OM':[55.923255,21.512583],'PA':[-80.782127,8.537981],'PE':[-75.015152,-9.189967],
  'PF':[-149.406843,-17.679742],'PG':[143.95555,-6.314993],'PH':[121.774017,12.879721],
  'PK':[69.345116,30.375321],'PL':[19.145136,51.919438],'PM':[-56.27111,46.941936],
  'PN':[-127.439308,-24.703615],'PR':[-66.590149,18.220833],'PS':[35.233154,31.952162],
  'PT':[-8.224454,39.399872],'PW':[134.58252,7.51498],'PY':[-58.443832,-23.442503],
  'QA':[51.183884,25.354826],'RE':[55.536384,-21.115141],'RO':[24.96676,45.943161],
  'RS':[21.005859,44.016521],'RU':[105.318756,61.52401],'RW':[29.873888,-1.940278],
  'SA':[45.079162,23.885942],'SB':[160.156194,-9.64571],'SC':[55.491977,-4.679574],
  'SD':[30.217636,12.862807],'SE':[18.643501,60.128161],'SG':[103.819836,1.352083],
  'SH':[-10.030696,-24.143474],'SI':[14.995463,46.151241],'SJ':[23.670272,77.553604],
  'SK':[19.699024,48.669026],'SL':[-11.779889,8.460555],'SM':[12.457777,43.94236],
  'SN':[-14.452362,14.497401],'SO':[46.199616,5.152149],'SR':[-56.027783,3.919305],
  'SS':[31.307,7.862],'ST':[6.613081,0.18636],'SV':[-88.89653,13.794185],
  'SY':[38.996815,34.802075],'SZ':[31.465866,-26.522503],'TC':[-71.797928,21.694025],
  'TD':[18.732207,15.454166],'TF':[69.348557,-49.280366],'TG':[0.824782,8.619543],
  'TH':[100.992541,15.870032],'TJ':[71.276093,38.861034],'TK':[-171.855881,-8.967363],
  'TL':[125.727539,-8.874217],'TM':[59.556278,38.969719],'TN':[9.537499,33.886917],
  'TO':[-175.198242,-21.178986],'TR':[35.243322,38.963745],'TT':[-61.222503,10.691803],
  'TV':[177.64933,-7.109535],'TW':[120.960515,23.69781],'TZ':[34.888822,-6.369028],
  'UA':[31.16558,48.379433],'UG':[32.290275,1.373333],'US':[-95.712891,37.09024],
  'UY':[-55.765835,-32.522779],'UZ':[64.585262,41.377491],'VA':[12.453389,41.902916],
  'VC':[-61.287228,12.984305],'VE':[-66.58973,6.42375],'VG':[-64.639968,18.420695],
  'VI':[-64.896335,18.335765],'VN':[108.277199,14.058324],'VU':[166.959158,-15.376706],
  'WF':[-177.156097,-13.768752],'WS':[-172.104629,-13.759029],'XK':[20.902977,42.602636],
  'YE':[48.516388,15.552727],'YT':[45.166244,-12.8275],'ZA':[22.937506,-30.559482],
  'ZM':[27.849332,-13.133897],'ZW':[29.154857,-19.015438],
};

// ISO2 → ISO3 lookup built from COUNTRY_LIST (used for HAPI requests)
const ISO2_TO_ISO3 = Object.fromEntries(COUNTRY_LIST.map(([iso3, , iso2]) => [iso2, iso3]));

// iso2 → World Bank fragility status (from archangel-countries.csv)
// Fragility map: iso2 → 'CONFLICT' | 'FRAGILITY'
// Seeded with the last known values as a fallback; overridden at runtime
// by /api/data/fragility which reads archangel-countries.csv directly.
// To update: edit static-data/countries/archangel-countries.csv and restart the server.
let FRAGILITY_MAP = {
  'AF':'CONFLICT','BF':'CONFLICT','BI':'FRAGILITY','CD':'CONFLICT','CF':'CONFLICT',
  'CG':'FRAGILITY','CM':'CONFLICT','ER':'FRAGILITY','ET':'CONFLICT','FM':'FRAGILITY',
  'GW':'FRAGILITY','HT':'CONFLICT','IO':'CONFLICT','KI':'FRAGILITY','KM':'FRAGILITY',
  'LB':'CONFLICT','LY':'FRAGILITY','MH':'FRAGILITY','ML':'CONFLICT','MM':'CONFLICT',
  'MZ':'CONFLICT','NE':'CONFLICT','PG':'FRAGILITY','PS':'CONFLICT','SB':'FRAGILITY',
  'SD':'CONFLICT','SO':'CONFLICT','SS':'CONFLICT','ST':'FRAGILITY','SY':'CONFLICT',
  'TD':'FRAGILITY','TL':'FRAGILITY','TV':'FRAGILITY','UA':'CONFLICT','VE':'FRAGILITY',
  'XK':'FRAGILITY','YE':'CONFLICT','ZW':'FRAGILITY',
};
// Load live map from CSV-backed endpoint (fire and forget)
fetch('/api/data/fragility').then(r => r.ok ? r.json() : null).then(map => {
  if (map && typeof map === 'object') FRAGILITY_MAP = map;
}).catch(() => {});


// ── Worldfactbook indicator extractor ────────────────────────

function decodeHtmlEntities(str) {
  // Decode in correct order: &amp; last to avoid double-decoding
  return str
    .replace(/&lt;/g,   '<')
    .replace(/&gt;/g,   '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g,  "'")
    .replace(/&amp;/g,  '&');
}

function wfText(obj, subkey) {
  if (obj == null) return null;
  if (typeof obj !== 'object') return String(obj);
  if (subkey && obj[subkey]) return wfText(obj[subkey]);
  if (obj.text) return decodeHtmlEntities(String(obj.text).replace(/<[^>]+>/g, '').trim());
  // Dynamic year key (e.g. "Unemployment rate 2024": {...})
  const yearKey = Object.keys(obj).find(k => /\d{4}/.test(k) && obj[k]?.text);
  if (yearKey) return decodeHtmlEntities(String(obj[yearKey].text).replace(/<[^>]+>/g, '').trim());
  return null;
}

function extractIndicators(wf) {
  if (!wf) return {};
  const pas = wf.peopleAndSociety || {};
  const eco = wf.economy          || {};
  const geo = wf.geography        || {};

  // Gini index: find the most recent year key
  const giniObj = eco['Gini Index coefficient - distribution of family income'] || {};
  const giniKey = Object.keys(giniObj).find(k => /\d{4}/.test(k) && giniObj[k]?.text);
  const gini    = giniKey ? wfText(giniObj[giniKey]) : null;

  return {
    population:        wf.population   != null ? Number(wf.population).toLocaleString('en-US') : null,
    gdp:               wf.gdp          != null ? `$${Number(wf.gdp).toLocaleString('en-US')} B` : null,
    gdpPerCapita:      wf.gdpPerCapita != null ? `$${Number(wf.gdpPerCapita).toLocaleString('en-US')}` : null,
    gdpGrowth:         wf.gdpGrowth    != null ? `${wf.gdpGrowth}%` : null,
    inflation:         wf.inflation    != null ? `${wf.inflation}%` : null,
    publicDebt:        wf.publicDebt   != null ? `${wf.publicDebt}%` : null,
    giniIndex:         gini,
    povertyLine:       wfText(eco['Population below poverty line']),
    unemployment:      wf.unemployment != null ? `${wf.unemployment}%` : null,
    youthUnemployment: wfText(eco['Youth unemployment rate (ages 15-24)'], 'total'),
    lifeExpectancy:    wf.lifeExpectancy != null ? `${wf.lifeExpectancy} yrs` : null,
    deathRate:         wfText(pas['Death rate']),
    netMigration:      wfText(pas['Net migration rate']),
    tobaccoUse:        wfText(pas['Tobacco use'], 'total'),
    alcoholUse:        (() => {
      const a = pas['Alcohol consumption per capita'];
      if (!a) return null;
      const total = wfText(a, 'total') || wfText(a);
      return total;
    })(),
    obesity:           wfText(pas['Obesity - adult prevalence rate']),
    mothersAge:        wfText(pas["Mother's mean age at first birth"]),
    maternalMortality: wfText(pas['Maternal mortality ratio']),
    infantMortality:   wfText(pas['Infant mortality rate'], 'total'),
    naturalHazards:    wfText(geo['Natural hazards']),
    religions:         wfText(pas['Religions']),
  };
}

async function fetchCountryInfo(slug) {
  try {
    const res = await fetch(`/api/countries/${encodeURIComponent(slug)}`);
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

async function fetchHapiNationalRisk(iso3) {
  try {
    const res = await fetch(`/api/hapi/national-risk/${encodeURIComponent(iso3)}`);
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

async function fetchHapiConflictEvents(iso3) {
  try {
    const res = await fetch(`/api/hapi/conflict-events/${encodeURIComponent(iso3)}`);
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

async function fetchWorldBankSecurity(iso3) {
  try {
    const res = await fetch(`/api/worldbank/security/${encodeURIComponent(iso3)}`);
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

async function fetchHapiGlobalAverages() {
  try {
    const res = await fetch('/api/hapi/national-risk-global');
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

async function fetchCauseOfDeath(iso3) {
  try {
    const res = await fetch(`/api/worldbank/cause-of-death/${encodeURIComponent(iso3)}`);
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

async function fetchHomicide(iso3) {
  try {
    const res = await fetch(`/api/worldbank/homicide/${encodeURIComponent(iso3)}`);
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

// ── Shell HTML ────────────────────────────────────────────────

function renderShell() {
  return `
<div class="oracle-layout">

  <div class="oracle-header">
    <div class="module">
      <div class="module__header">
        <span class="module__id">ORC-00</span>
        <span class="module__title" data-scramble="ORACLE — ANALYTICS ENGINE">ORACLE — ANALYTICS ENGINE</span>
        <span class="module__status pulse-cyan" id="oracle-status">PROCESSING</span>
      </div>
    </div>
  </div>

  <!-- Interactive global map — 3-panel layout -->
  <div class="module">
    <div class="module__header map__header">
      <span class="module__id">ORC-MAP</span>
      <span class="module__title" id="oracle-map-title" data-scramble="GLOBAL INTELLIGENCE MAP — WORLD">GLOBAL INTELLIGENCE MAP — WORLD</span>
      <div class="oracle-map-controls">
        <span class="oracle-map-ctrl-label">CTR</span>
        <button class="btn btn--ghost btn--sm oracle-map-btn active" id="btn-ov-dark" aria-label="Center tactical view">TACTICAL</button>
        <button class="btn btn--ghost btn--sm oracle-map-btn" id="btn-ov-sat" aria-label="Center satellite view">SATELLITE</button>
        <span class="oracle-map-ctrl-sep">|</span>
        <span class="oracle-map-ctrl-label">ZM</span>
        <button class="btn btn--ghost btn--sm oracle-map-btn" id="btn-map-dark" aria-label="Zoom tactical view">TACTICAL</button>
        <button class="btn btn--ghost btn--sm oracle-map-btn active" id="btn-map-sat" aria-label="Zoom satellite view">SATELLITE</button>
        <button class="btn btn--ghost btn--sm" id="btn-reset-country" aria-label="Reset to world" style="display:none">✕ RESET</button>
      </div>
    </div>
    <div class="oracle-map-panels">

      <!-- Left: searchable country list -->
      <div class="oracle-country-panel">
        <input type="search" id="oracle-country-search" class="oracle-country-search"
               placeholder="FILTER COUNTRIES…" autocomplete="off" spellcheck="false" />
        <ul class="oracle-country-list" id="oracle-country-list" role="listbox"></ul>
      </div>

      <!-- Center: overview / global map -->
      <div class="oracle-map-overview">
        <div class="oracle-map-container" id="oracle-map"></div>
        <div class="oracle-map-hint mono text-dim">OVERVIEW — CLICK TO SELECT</div>
      </div>

      <!-- Right: zoom / detail map -->
      <div class="oracle-map-detail">
        <div class="oracle-map-container" id="oracle-map-zoom"></div>
        <div class="oracle-map-hint mono text-dim">ZOOM VIEW</div>
      </div>

    </div>
  </div>

  <!-- Country / World indicators -->
  <div class="module" id="oracle-indicators">
    <div class="module__header">
      <span class="module__id">ORC-IND</span>
      <span class="module__title" id="indicators-title" data-scramble="INDICATORS">INDICATORS</span>
      <span class="module__status pulse-cyan" id="indicators-status">LOADING</span>
    </div>
    <div class="module__body">
      <div class="oracle-indicators-grid" id="indicators-grid">
        <p class="text-dim uppercase-label">FETCHING GLOBAL DATA…</p>
      </div>
    </div>
  </div>

  <!-- Security Situation — collapsible, closed by default -->
  <div class="collapsible-section oracle-section">
    <button class="collapsible-header" id="collapse-security" aria-expanded="false" aria-controls="body-security">
      <span class="oracle-section__title">>> SECURITY SITUATION</span>
    </button>
    <div class="collapsible-body hidden" id="body-security">
      <div class="module" id="oracle-security">
        <div class="module__header">
          <span class="module__id">ORC-SEC</span>
          <span class="module__title" id="security-title" data-scramble="SECURITY SITUATION">SECURITY SITUATION</span>
          <span class="module__status" id="security-status">—</span>
        </div>
        <div class="module__body" id="security-body">
          <p class="text-dim" style="font-size:10px;text-transform:uppercase;letter-spacing:.05em">SELECT A COUNTRY TO VIEW SECURITY DATA</p>
        </div>
      </div>
    </div>
  </div>

  <!-- Most Wanted Intelligence (collapsible, closed by default) -->
  <div class="collapsible-section oracle-section">
    <button class="collapsible-header" id="collapse-fugitive" aria-expanded="false" aria-controls="body-fugitive">
      <span class="oracle-section__title">>> MOST WANTED INTELLIGENCE</span>
    </button>
    <div class="collapsible-body hidden" id="body-fugitive">
      <!-- FBI + Interpol + UN stat counters -->
      <div class="grid-5 mwi-stat-grid" style="margin-bottom:var(--space-4)">
        <div class="stat module scan-beam"><div class="module__body">
          <p class="stat__label uppercase-label text-muted">FBI WANTED</p>
          <p class="stat__value" id="stat-fbi">—</p>
          <p class="stat__sub text-dim" id="stat-fbi-sub">ACTIVE MOST WANTED</p>
        </div></div>
        <div class="stat module"><div class="module__body">
          <p class="stat__label uppercase-label text-muted">RED NOTICE</p>
          <p class="stat__value" id="stat-red">—</p>
          <p class="stat__sub text-dim" id="stat-red-sub">INTERPOL WANTED</p>
        </div></div>
        <div class="stat module"><div class="module__body">
          <p class="stat__label uppercase-label text-muted">YELLOW NOTICE</p>
          <p class="stat__value" id="stat-yellow">—</p>
          <p class="stat__sub text-dim" id="stat-yellow-sub">MISSING PERSONS</p>
        </div></div>
        <div class="stat module"><div class="module__body">
          <p class="stat__label uppercase-label text-muted">UN SANCTIONS</p>
          <p class="stat__value" id="stat-un">—</p>
          <p class="stat__sub text-dim">LISTED INDIVIDUALS</p>
        </div></div>
        <div class="stat module"><div class="module__body">
          <p class="stat__label uppercase-label text-muted">OPENSANCTIONS</p>
          <p class="stat__value" id="stat-os">—</p>
          <p class="stat__sub text-dim" id="stat-os-sub">WARRANTS &amp; CRIMINALS</p>
        </div></div>
      </div>
      <!-- Sex Distribution: 3 donuts (FBI / Red / Yellow) -->
      <div class="module" id="chart-sex-wrap" style="margin-bottom:var(--space-3)">
        <div class="module__header"><span class="module__id">ORC-MW01</span><span class="module__title">SEX DISTRIBUTION</span></div>
        <div class="module__body" style="display:grid;grid-template-columns:repeat(3,1fr);gap:var(--space-4)">
          <div>
            <p class="uppercase-label text-muted" style="font-size:10px;letter-spacing:.08em;margin-bottom:var(--space-2)">FBI WANTED</p>
            <div id="chart-sex-fbi"></div>
          </div>
          <div>
            <p class="uppercase-label text-muted" style="font-size:10px;letter-spacing:.08em;margin-bottom:var(--space-2)">INTERPOL RED</p>
            <div id="chart-sex-red"></div>
          </div>
          <div>
            <p class="uppercase-label text-muted" style="font-size:10px;letter-spacing:.08em;margin-bottom:var(--space-2)">INTERPOL YELLOW</p>
            <div id="chart-sex-yellow"></div>
          </div>
        </div>
      </div>
      <!-- Top Nationalities: FBI + Interpol Red + Yellow (world only) -->
      <div class="module" id="chart-world-nat-row" style="margin-bottom:var(--space-3)">
        <div class="module__header"><span class="module__id">ORC-MW02</span><span class="module__title">TOP NATIONALITIES</span></div>
        <div class="module__body nat-grid" style="display:grid;grid-template-columns:repeat(3,1fr);gap:var(--space-4)">
          <div>
            <p class="uppercase-label text-muted" style="font-size:10px;letter-spacing:.08em;margin-bottom:var(--space-2)">FBI WANTED</p>
            <div class="chart-body" id="chart-nat-fbi"></div>
          </div>
          <div>
            <p class="uppercase-label text-muted" style="font-size:10px;letter-spacing:.08em;margin-bottom:var(--space-2)">INTERPOL RED</p>
            <div class="chart-body" id="chart-nat-red"></div>
          </div>
          <div>
            <p class="uppercase-label text-muted" style="font-size:10px;letter-spacing:.08em;margin-bottom:var(--space-2)">INTERPOL YELLOW</p>
            <div class="chart-body" id="chart-nat-yellow"></div>
          </div>
        </div>
      </div>
      <!-- Person Classification (1/3) + Subject Categories (2/3) (world only) -->
      <div id="chart-world-row2" class="mwi-row2" style="display:grid;grid-template-columns:1fr 2fr;gap:var(--module-gap);margin-bottom:var(--space-3);align-items:start">
        <div class="module" id="chart-person-class-wrap">
          <div class="module__header"><span class="module__id">ORC-MW03</span><span class="module__title">PERSON CLASSIFICATION — FBI</span></div>
          <div class="module__body chart-body" id="chart-person-class"></div>
        </div>
        <div class="module" id="chart-subjects-wrap">
          <div class="module__header"><span class="module__id">ORC-MW04</span><span class="module__title">SUBJECT CATEGORIES — FBI</span></div>
          <div class="module__body" id="chart-subjects" style="overflow-y:auto;max-height:337px;"></div>
        </div>
      </div>
    </div>
  </div>

  <!-- Intentional Homicide (collapsed) -->
  <div class="collapsible-section oracle-section">
    <button class="collapsible-header" id="collapse-homicide" aria-expanded="false" aria-controls="body-homicide">
      <span class="oracle-section__title">>> INTENTIONAL HOMICIDE — WORLD BANK</span>
    </button>
    <div class="collapsible-body hidden" id="body-homicide">
      <div class="module" id="oracle-homicide">
        <div class="module__header">
          <span class="module__id">ORC-HOM</span>
          <span class="module__title" id="homicide-title" data-scramble="INTENTIONAL HOMICIDE RATE / 100K">INTENTIONAL HOMICIDE RATE / 100K</span>
          <span class="module__status" id="homicide-status">—</span>
        </div>
        <div class="module__body" id="homicide-body">
          <p class="text-dim" style="font-size:10px;text-transform:uppercase;letter-spacing:.06em">LOADING WORLD DATA…</p>
        </div>
      </div>
    </div>
  </div>

  <!-- Drug Use (collapsed) -->
  <div class="collapsible-section oracle-section">
    <button class="collapsible-header" id="collapse-drugs" aria-expanded="false" aria-controls="body-drugs">
      <span class="oracle-section__title">>> DRUG USE AND CRIMES — UNODC</span>
    </button>
    <div class="collapsible-body hidden" id="body-drugs">
      <div class="module" id="oracle-drugs">
        <div class="module__header">
          <span class="module__id">ORC-DRU</span>
          <span class="module__title" id="drugs-title" data-scramble="DRUG USE AND CRIMES — UNODC">DRUG USE AND CRIMES — UNODC</span>
          <span class="module__status" id="drugs-status">—</span>
        </div>
        <div class="module__body" id="drugs-body">
          <div class="drug-tabs" id="drug-tabs">
            <button class="drug-tab active" data-tab="prevalence">PREVALENCE</button>
            <button class="drug-tab" data-tab="trends">TRENDS</button>
            <button class="drug-tab" data-tab="seizures">SEIZURES</button>
            <button class="drug-tab" data-tab="labs">CLANDESTINE LABS</button>
            <button class="drug-tab" data-tab="crimes">DRUG-RELATED CRIME</button>
          </div>
          <div id="drug-pane-prevalence" class="drug-pane"></div>
          <div id="drug-pane-trends"     class="drug-pane" style="display:none"></div>
          <div id="drug-pane-seizures"   class="drug-pane" style="display:none"></div>
          <div id="drug-pane-labs"       class="drug-pane" style="display:none"></div>
          <div id="drug-pane-crimes"     class="drug-pane" style="display:none"></div>
        </div>
      </div>
    </div>
  </div>

  <!-- Sexual & Violent Crimes (collapsed) -->
  <div class="collapsible-section oracle-section">
    <button class="collapsible-header" id="collapse-violent" aria-expanded="false" aria-controls="body-violent">
      <span class="oracle-section__title">>> SEXUAL &amp; VIOLENT CRIMES — UNODC</span>
    </button>
    <div class="collapsible-body hidden" id="body-violent">
      <div class="module" id="oracle-violent">
        <div class="module__header">
          <span class="module__id">ORC-SVC</span>
          <span class="module__title" id="violent-title" data-scramble="SEXUAL &amp; VIOLENT CRIMES — UNODC">SEXUAL &amp; VIOLENT CRIMES — UNODC</span>
          <span class="module__status" id="violent-status">—</span>
        </div>
        <div class="module__body" id="violent-body">
          <div class="drug-controls" id="svc-controls">
            <div class="drug-ctrl">
              <label class="drug-ctrl__label">DIMENSION</label>
              <select class="drug-ctrl__select" id="svc-dimension">
                <option value="by type of offence">By Type of Offence</option>
                <option value="by relationship to perpetrator">By Relationship to Perpetrator</option>
              </select>
            </div>
            <div class="drug-ctrl">
              <label class="drug-ctrl__label">INDICATOR</label>
              <select class="drug-ctrl__select" id="svc-indicator"></select>
            </div>
            <div class="drug-ctrl">
              <label class="drug-ctrl__label">CATEGORY</label>
              <select class="drug-ctrl__select" id="svc-category"></select>
            </div>
            <div class="drug-ctrl">
              <label class="drug-ctrl__label">UNIT</label>
              <select class="drug-ctrl__select" id="svc-unit">
                <option value="Rate per 100,000 population">Rate / 100K</option>
                <option value="Counts">Counts</option>
              </select>
            </div>
            <div class="drug-ctrl" id="svc-year-ctrl" style="display:none">
              <label class="drug-ctrl__label">YEAR</label>
              <select class="drug-ctrl__select" id="svc-year"></select>
            </div>
          </div>
          <div id="svc-sex-toggles" style="display:none;gap:6px;margin-bottom:12px;flex-wrap:wrap"></div>
          <div id="svc-chart-area"></div>
          <div id="svc-table-area" style="margin-top:16px"></div>
        </div>
      </div>
    </div>
  </div>

  <!-- Corruption & Other Crimes (collapsed) -->
  <div class="collapsible-section oracle-section">
    <button class="collapsible-header" id="collapse-corruption" aria-expanded="false" aria-controls="body-corruption">
      <span class="oracle-section__title">>> CORRUPTION &amp; OTHER CRIMES — UNODC</span>
    </button>
    <div class="collapsible-body hidden" id="body-corruption">
      <div class="module" id="oracle-corruption">
        <div class="module__header">
          <span class="module__id">ORC-COR</span>
          <span class="module__title" id="corr-title" data-scramble="CORRUPTION &amp; OTHER CRIMES — UNODC">CORRUPTION &amp; OTHER CRIMES — UNODC</span>
          <span class="module__status" id="corr-status">—</span>
        </div>
        <div class="module__body" id="corr-body">
          <div id="cpi-bar-wrap" style="margin-bottom:var(--space-4)"></div>
          <div class="divider" style="margin-top:var(--space-5)"></div>
          <div class="drug-controls" id="corr-controls">
            <div class="drug-ctrl">
              <label class="drug-ctrl__label">DIMENSION</label>
              <select class="drug-ctrl__select" id="corr-dimension">
                <option value="by type of offence">By Type of Offence</option>
                <option value="Total">Total (Bribery Prevalence)</option>
              </select>
            </div>
            <div class="drug-ctrl">
              <label class="drug-ctrl__label">INDICATOR</label>
              <select class="drug-ctrl__select" id="corr-indicator"></select>
            </div>
            <div class="drug-ctrl">
              <label class="drug-ctrl__label">CATEGORY</label>
              <select class="drug-ctrl__select" id="corr-category"></select>
            </div>
            <div class="drug-ctrl">
              <label class="drug-ctrl__label">UNIT</label>
              <select class="drug-ctrl__select" id="corr-unit"></select>
            </div>
            <div class="drug-ctrl" id="corr-year-ctrl" style="display:none">
              <label class="drug-ctrl__label">YEAR</label>
              <select class="drug-ctrl__select" id="corr-year"></select>
            </div>
          </div>
          <div id="corr-sex-toggles" style="display:none;gap:6px;margin-bottom:12px;flex-wrap:wrap"></div>
          <div id="corr-chart-area"></div>
          <div id="corr-table-area" style="margin-top:16px"></div>
        </div>
      </div>
    </div>
  </div>

  <!-- Access to Justice (collapsed) -->
  <div class="collapsible-section oracle-section">
    <button class="collapsible-header" id="collapse-justice" aria-expanded="false" aria-controls="body-justice">
      <span class="oracle-section__title">>> ACCESS TO JUSTICE — UNODC</span>
    </button>
    <div class="collapsible-body hidden" id="body-justice">
      <div class="module" id="oracle-justice">
        <div class="module__header">
          <span class="module__id">ORC-ATJ</span>
          <span class="module__title" id="just-title" data-scramble="ACCESS TO JUSTICE — UNODC">ACCESS TO JUSTICE — UNODC</span>
          <span class="module__status" id="just-status">—</span>
        </div>
        <div class="module__body" id="just-body">
          <div class="drug-controls" id="just-controls">
            <div class="drug-ctrl">
              <label class="drug-ctrl__label">INDICATOR</label>
              <select class="drug-ctrl__select" id="just-indicator"></select>
            </div>
            <div class="drug-ctrl">
              <label class="drug-ctrl__label">DIMENSION</label>
              <select class="drug-ctrl__select" id="just-dimension"></select>
            </div>
            <div class="drug-ctrl">
              <label class="drug-ctrl__label">CATEGORY</label>
              <select class="drug-ctrl__select" id="just-category"></select>
            </div>
            <div class="drug-ctrl">
              <label class="drug-ctrl__label">AGE</label>
              <select class="drug-ctrl__select" id="just-age">
                <option value="Total" selected>Total</option>
                <option value="Adult">Adult</option>
                <option value="Juveniles">Juveniles</option>
              </select>
            </div>
            <div class="drug-ctrl">
              <label class="drug-ctrl__label">UNIT</label>
              <select class="drug-ctrl__select" id="just-unit"></select>
            </div>
            <div class="drug-ctrl" id="just-year-ctrl" style="display:none">
              <label class="drug-ctrl__label">YEAR</label>
              <select class="drug-ctrl__select" id="just-year"></select>
            </div>
          </div>
          <div id="just-sex-toggles" style="display:none;gap:6px;margin-bottom:12px;flex-wrap:wrap"></div>
          <div id="just-chart-area"></div>
          <div id="just-table-area" style="margin-top:16px"></div>
        </div>
      </div>
    </div>
  </div>

  <!-- Trafficking (collapsed) -->
  <div class="collapsible-section oracle-section" style="margin-bottom:3rem">
    <button class="collapsible-header" id="collapse-trafficking" aria-expanded="false" aria-controls="body-trafficking">
      <span class="oracle-section__title">>> TRAFFICKING — UNODC</span>
    </button>
    <div class="collapsible-body hidden" id="body-trafficking">
      <div class="module" id="oracle-trafficking">
        <div class="module__header">
          <span class="module__id">ORC-TRF</span>
          <span class="module__title" id="traf-title" data-scramble="TRAFFICKING">TRAFFICKING</span>
          <span class="module__status" id="traf-status">—</span>
        </div>
        <div class="module__body" id="traf-body">

          <!-- Type tabs -->
          <div style="display:flex;gap:6px;margin-bottom:16px;flex-wrap:wrap">
            <button class="drug-tab active" id="traf-tab-firearms">FIREARMS</button>
            <button class="drug-tab" id="traf-tab-human">HUMAN</button>
            <button class="drug-tab" id="traf-tab-wildlife">WILDLIFE</button>
          </div>

          <!-- ── FIREARMS PANE ── -->
          <div id="traf-firearms-pane">
            <div class="drug-controls">
              <div class="drug-ctrl">
                <label class="drug-ctrl__label">INDICATOR</label>
                <select class="drug-ctrl__select" id="traf-fa-indicator"></select>
              </div>
              <div class="drug-ctrl">
                <label class="drug-ctrl__label">DIMENSION</label>
                <select class="drug-ctrl__select" id="traf-fa-dimension"></select>
              </div>
              <div class="drug-ctrl">
                <label class="drug-ctrl__label">CATEGORY</label>
                <select class="drug-ctrl__select" id="traf-fa-category"></select>
              </div>
              <div class="drug-ctrl">
                <label class="drug-ctrl__label">AGE</label>
                <select class="drug-ctrl__select" id="traf-fa-age"></select>
              </div>
              <div class="drug-ctrl" id="traf-fa-sex-ctrl">
                <label class="drug-ctrl__label">SEX</label>
                <select class="drug-ctrl__select" id="traf-fa-sex"></select>
              </div>
              <div class="drug-ctrl" id="traf-fa-year-ctrl" style="display:none">
                <label class="drug-ctrl__label">YEAR</label>
                <select class="drug-ctrl__select" id="traf-fa-year"></select>
              </div>
            </div>
            <div id="traf-fa-sex-toggles" style="display:none;gap:6px;margin-bottom:12px;flex-wrap:wrap"></div>
            <div id="traf-fa-chart-area" class="chart-body" style="min-height:220px"></div>
            <div id="traf-fa-table-area" style="margin-top:16px"></div>
          </div>

          <!-- ── HUMAN TRAFFICKING PANE ── -->
          <div id="traf-human-pane" style="display:none">
            <div class="drug-controls">
              <div class="drug-ctrl">
                <label class="drug-ctrl__label">INDICATOR</label>
                <select class="drug-ctrl__select" id="traf-hu-indicator"></select>
              </div>
              <div class="drug-ctrl" id="traf-hu-dim-ctrl">
                <label class="drug-ctrl__label">DIMENSION</label>
                <select class="drug-ctrl__select" id="traf-hu-dimension"></select>
              </div>
              <div class="drug-ctrl" id="traf-hu-cat-ctrl">
                <label class="drug-ctrl__label">CATEGORY</label>
                <select class="drug-ctrl__select" id="traf-hu-category"></select>
              </div>
              <div class="drug-ctrl">
                <label class="drug-ctrl__label">AGE</label>
                <select class="drug-ctrl__select" id="traf-hu-age"></select>
              </div>
              <div class="drug-ctrl" id="traf-hu-sex-ctrl">
                <label class="drug-ctrl__label">SEX</label>
                <select class="drug-ctrl__select" id="traf-hu-sex"></select>
              </div>
              <div class="drug-ctrl" id="traf-hu-year-ctrl" style="display:none">
                <label class="drug-ctrl__label">YEAR</label>
                <select class="drug-ctrl__select" id="traf-hu-year"></select>
              </div>
            </div>
            <div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap;align-items:center">
              <div id="traf-hu-sex-toggles" style="display:none;gap:6px;flex-wrap:wrap"></div>
              <button id="traf-hu-range-btn" class="drug-tab" style="display:none;margin-left:auto">SHOW MAX</button>
            </div>
            <div id="traf-hu-chart-area" class="chart-body" style="min-height:220px"></div>
            <div id="traf-hu-table-area" style="margin-top:16px"></div>
          </div>

          <!-- ── WILDLIFE PANE ── -->
          <div id="traf-wildlife-pane" style="display:none">
            <div class="drug-controls">
              <div class="drug-ctrl">
                <label class="drug-ctrl__label">TAXONOMIC GROUP</label>
                <select class="drug-ctrl__select" id="traf-wl-taxonomic"></select>
              </div>
              <div class="drug-ctrl">
                <label class="drug-ctrl__label">SERIES</label>
                <select class="drug-ctrl__select" id="traf-wl-series"></select>
              </div>
            </div>
            <div id="traf-wl-chart-area" class="chart-body" style="min-height:220px"></div>
            <div id="traf-wl-table-area" style="margin-top:16px"></div>
          </div>

        </div><!-- /traf-body -->
      </div><!-- /oracle-trafficking -->
    </div><!-- /body-trafficking -->
  </div><!-- /collapsible-section trafficking -->

</div>`;
}

// ── D3 Chart helpers ──────────────────────────────────────────

function svgContainer(mountEl, { width = 400, height = 220, margin = { top: 12, right: 20, bottom: 36, left: 56 } } = {}) {
  const W = mountEl.clientWidth || width;
  const H = height;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.style.width  = '100%';
  svg.style.height = `${H}px`;
  svg.style.overflow = 'visible';
  mountEl.appendChild(svg);
  return { svg, W, H, margin };
}

async function drawDonut(mountEl, data, { title = '' } = {}) {
  if (!data.length) return;
  const D3 = await d3();

  const W = 240, H = 240, R = 90;

  // Wrapper keeps the donut + legend centred regardless of mountEl width
  const wrapper = document.createElement('div');
  wrapper.style.cssText = 'display:flex;flex-direction:column;align-items:center;';
  mountEl.appendChild(wrapper);

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.style.cssText = `display:block;width:min(${W}px,100%);height:auto;`;
  wrapper.appendChild(svg);

  const g = D3.select(svg).append('g').attr('transform', `translate(${W / 2},${H / 2})`);

  const pie   = D3.pie().value(d => d.value).sort(null);
  const arc   = D3.arc().innerRadius(R * 0.55).outerRadius(R);
  const color = D3.scaleOrdinal(PALETTE);

  pie(data).forEach((d, i) => {
    g.append('path')
      .attr('d', arc(d))
      .attr('fill', color(i))
      .attr('stroke', '#121318')
      .attr('stroke-width', 2);

    // Label if slice is big enough
    if (d.endAngle - d.startAngle > 0.3) {
      const c = arc.centroid(d);
      g.append('text')
        .attr('transform', `translate(${c})`)
        .attr('text-anchor', 'middle')
        .attr('font-size', '11')
        .attr('font-weight', 'bold')
        .attr('font-family', 'var(--font-body)')
        .attr('fill', '#121318')
        .text(d.data.label.slice(0, 10).toUpperCase());
    }
  });

  // Legend — appended to wrapper so it stays centred with the SVG
  data.forEach((d, i) => {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:6px;margin:2px 0;font-size:11px;color:#9ca3af;width:100%;max-width:200px';
    row.innerHTML = `<span style="width:10px;height:10px;border-radius:2px;background:${PALETTE[i % PALETTE.length]};flex-shrink:0"></span>${escapeHtml(d.label)} <span style="color:#00dbe9;margin-left:auto">${d.value}</span>`;
    wrapper.appendChild(row);
  });
}

async function drawBar(mountEl, data, { xLabel = '', yLabel = '', horizontal = false, marginLeft = null } = {}) {
  if (!data.length) return;
  const D3 = await d3();

  const W = mountEl.clientWidth || mountEl.parentElement?.clientWidth || 400;
  const H = horizontal ? Math.max(180, data.length * 26) : 220;
  const leftM = marginLeft ?? (horizontal ? 140 : 40);
  const margin = { top: 12, right: 20, bottom: horizontal ? 28 : 40, left: leftM };
  const innerW = W - margin.left - margin.right;
  const innerH = H - margin.top - margin.bottom;

  const { svg } = svgContainer(mountEl, { width: W, height: H });
  svg.style.height = 'auto'; // scale proportionally with width:100%
  const g = D3.select(svg)
    .append('g')
    .attr('transform', `translate(${margin.left},${margin.top})`);

  if (horizontal) {
    const y = D3.scaleBand().domain(data.map(d => d.label)).range([0, innerH]).padding(0.25);
    const x = D3.scaleLinear().domain([0, D3.max(data, d => d.value)]).range([0, innerW]).nice();

    g.append('g').call(D3.axisLeft(y).tickSize(0))
      .selectAll('text').attr('fill', '#9ca3af').attr('font-size', 11);
    g.append('g').attr('transform', `translate(0,${innerH})`).call(D3.axisBottom(x).ticks(5).tickFormat(D3.format('.2s')))
      .selectAll('text').attr('fill', '#9ca3af').attr('font-size', 10);

    g.selectAll('.bar').data(data).enter().append('rect')
      .attr('class', 'bar')
      .attr('x', 0)
      .attr('y', d => y(d.label))
      .attr('width', d => x(d.value))
      .attr('height', y.bandwidth())
      .attr('fill', CYAN);
  } else {
    const x = D3.scaleBand().domain(data.map(d => d.label)).range([0, innerW]).padding(0.2);
    const y = D3.scaleLinear().domain([0, D3.max(data, d => d.value)]).range([innerH, 0]).nice();

    g.append('g').attr('transform', `translate(0,${innerH})`).call(D3.axisBottom(x).tickSize(0))
      .selectAll('text').attr('fill', '#9ca3af').attr('font-size', 10).attr('transform', 'rotate(-30)').attr('text-anchor', 'end');
    g.append('g').call(D3.axisLeft(y).ticks(5).tickFormat(D3.format('.2s')))
      .selectAll('text').attr('fill', '#9ca3af').attr('font-size', 10);

    g.selectAll('.bar').data(data).enter().append('rect')
      .attr('x', d => x(d.label))
      .attr('y', d => y(d.value))
      .attr('width', x.bandwidth())
      .attr('height', d => innerH - y(d.value))
      .attr('fill', CYAN);
  }

  // Remove domain lines
  g.selectAll('.domain').attr('stroke', MUTED);
  g.selectAll('.tick line').attr('stroke', MUTED);
}

async function drawLine(mountEl, series, { yLabel = '', curve = 'monotone' } = {}) {
  // series: [{ label, data: [{year, value}] }]
  if (!series.length) return;
  const D3 = await d3();

  // Unique, sorted years across all series — used for axis ticks
  const allPts    = series.flatMap(s => s.data);
  const allYears  = [...new Set(allPts.map(d => d.year))].sort((a, b) => a - b);
  const xDomain   = [allYears[0], allYears[allYears.length - 1]];
  const yMax      = D3.max(allPts, d => d.value) || 1;
  const curveType = curve === 'linear' ? D3.curveLinear : D3.curveMonotoneX;

  // Legend always rendered below chart (2 items per row, single- and multi-series alike)
  const legendRows  = Math.ceil(series.length / 2);
  const legendH     = legendRows * 16 + 8;
  const H           = 240 + legendH;
  const margin      = { top: 12, right: 16, bottom: 36, left: 40 };

  function doRender(W) {
    mountEl.innerHTML = '';
    const innerW = W - margin.left - margin.right;
    const innerH = H - margin.top - margin.bottom - legendH;

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.style.width    = '100%';
    svg.style.height   = `${H}px`;
    svg.style.overflow = 'visible';
    svg.style.display  = 'block';
    mountEl.appendChild(svg);

    const g = D3.select(svg).append('g').attr('transform', `translate(${margin.left},${margin.top})`);
    const x = D3.scaleLinear().domain(xDomain).range([0, innerW]);
    const y = D3.scaleLinear().domain([0, yMax]).range([innerH, 0]).nice();
    const line = D3.line().x(d => x(d.year)).y(d => y(d.value)).curve(curveType);

    // Grid lines
    g.append('g').call(D3.axisLeft(y).ticks(5).tickSize(-innerW).tickFormat(D3.format('.2s')))
      .selectAll('text').attr('fill', '#9ca3af').attr('font-size', 10);
    g.selectAll('.tick line').attr('stroke', '#2d3748').attr('stroke-dasharray', '3,3');
    // On wide charts (desktop/tablet) show all data-year ticks; on narrow screens reduce them
    let xTicks;
    if (innerW >= 480) {
      xTicks = allYears; // desktop: every data year
    } else {
      const maxTicks = Math.max(3, Math.floor(innerW / 60));
      const tickStep = Math.max(1, Math.ceil(allYears.length / maxTicks));
      xTicks = allYears.filter((_, i) => i % tickStep === 0);
    }
    g.append('g').attr('transform', `translate(0,${innerH})`)
      .call(D3.axisBottom(x).tickValues(xTicks).tickFormat(D3.format('d')))
      .selectAll('text').attr('fill', '#9ca3af').attr('font-size', 10);
    g.selectAll('.domain').attr('stroke', MUTED);

    series.forEach((s, i) => {
      const col = s.color || PALETTE[i % PALETTE.length];
      g.append('path')
        .datum(s.data)
        .attr('fill', 'none')
        .attr('stroke', col)
        .attr('stroke-width', 1.5)
        .attr('d', line);
    });

    // Legend below chart area — always rendered (2 items per row)
    const lg = D3.select(svg).append('g')
      .attr('transform', `translate(${margin.left},${margin.top + innerH + margin.bottom})`);
    series.forEach((s, i) => {
      const col  = s.color || PALETTE[i % PALETTE.length];
      const col2 = i % 2;
      const row2 = Math.floor(i / 2);
      const lx   = col2 * (innerW / 2);
      const ly   = row2 * 16;
      lg.append('line').attr('x1', lx).attr('y1', ly + 6).attr('x2', lx + 14).attr('y2', ly + 6)
        .attr('stroke', col).attr('stroke-width', 2);
      lg.append('text').attr('x', lx + 18).attr('y', ly + 10)
        .attr('fill', '#9ca3af').attr('font-size', 9).text(s.label);
    });
  }

  const initialW = mountEl.getBoundingClientRect().width || mountEl.clientWidth;
  doRender(initialW || 500);

  if (!initialW) {
    const ro = new ResizeObserver(entries => {
      const w = entries[0]?.contentRect.width;
      if (w > 0) { ro.disconnect(); doRender(w); }
    });
    ro.observe(mountEl);
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ── Data processing helpers ───────────────────────────────────

function countByKey(items, key) {
  const map = {};
  items.forEach(item => {
    const v = item[key] || 'UNKNOWN';
    map[v] = (map[v] || 0) + 1;
  });
  return Object.entries(map)
    .sort((a, b) => b[1] - a[1])
    .map(([label, value]) => ({ label, value }));
}

function topN(arr, n = 10) {
  return arr.slice(0, n);
}

// ── Build charts ──────────────────────────────────────────────

async function buildFugitiveCharts(container, fbiItems, iso2 = null, countryName = null) {
  const natParam = iso2 ? { nationality: iso2.toUpperCase() } : {};

  // ── When country selected: hide world-only containers ──
  const worldOnlyEls = [
    { id: '#chart-world-nat-row', display: '' },
    { id: '#chart-world-row2',    display: 'grid' }, // restore inline grid when showing
  ];
  worldOnlyEls.forEach(({ id, display }) => {
    const el = container.querySelector(id);
    if (el) el.style.display = iso2 ? 'none' : display;
  });

  // Clear chart mounts before (re)drawing
  ['#chart-sex-fbi','#chart-sex-red','#chart-sex-yellow',
   '#chart-subjects','#chart-person-class',
   '#chart-nat-fbi','#chart-nat-red','#chart-nat-yellow']
    .forEach(id => { const el = container.querySelector(id); if (el) el.innerHTML = ''; });

  // ── Sex Distribution: fetch Interpol sex counts via API in parallel ──
  const [[redMaleData, redFemaleData, redUnknownData], [yelMaleData, yelFemaleData, yelUnknownData]] = await Promise.all([
    Promise.all([
      getRedNotices({ sexId: 'M', resultPerPage: 1, ...natParam }).catch(() => ({ total: 0 })),
      getRedNotices({ sexId: 'F', resultPerPage: 1, ...natParam }).catch(() => ({ total: 0 })),
      getRedNotices({ sexId: 'U', resultPerPage: 1, ...natParam }).catch(() => ({ total: 0 })),
    ]),
    Promise.all([
      getYellowNotices({ sexId: 'M', resultPerPage: 1, ...natParam }).catch(() => ({ total: 0 })),
      getYellowNotices({ sexId: 'F', resultPerPage: 1, ...natParam }).catch(() => ({ total: 0 })),
      getYellowNotices({ sexId: 'U', resultPerPage: 1, ...natParam }).catch(() => ({ total: 0 })),
    ]),
  ]);
  const redMale    = redMaleData.total    || 0;
  const redFemale  = redFemaleData.total  || 0;
  const redUnknown = redUnknownData.total || 0;
  const yelMale    = yelMaleData.total    || 0;
  const yelFemale  = yelFemaleData.total  || 0;
  const yelUnknown = yelUnknownData.total || 0;

  // FBI sex: filter by country if selected, then count
  let fbiBucket = fbiItems;
  if (iso2 && countryName) {
    const nameLC  = countryName.toLowerCase();
    const codeUC  = iso2.toUpperCase();
    fbiBucket = fbiItems.filter(item =>
      (item.countries || []).some(c => c.toLowerCase() === nameLC) ||
      fbiNatAllIso2(item.nationality).includes(codeUC)
    );
  }
  const fbiMale    = fbiBucket.filter(d => /^m/i.test(d.sex)).length;
  const fbiFemale  = fbiBucket.filter(d => /^f/i.test(d.sex)).length;
  const fbiUnknown = fbiBucket.filter(d => !d.sex || (!/^m/i.test(d.sex) && !/^f/i.test(d.sex))).length;

  const fbiSexMount = container.querySelector('#chart-sex-fbi');
  if (fbiSexMount) {
    const fbiSexData = [{ label: 'M', value: fbiMale }, { label: 'F', value: fbiFemale }, { label: 'U', value: fbiUnknown }].filter(d => d.value > 0);
    if (fbiSexData.length) await drawDonut(fbiSexMount, fbiSexData);
    else fbiSexMount.innerHTML = '<p class="text-dim">No data</p>';
  }

  const redSexMount = container.querySelector('#chart-sex-red');
  if (redSexMount) {
    const redSexData = [{ label: 'M', value: redMale }, { label: 'F', value: redFemale }, { label: 'U', value: redUnknown }].filter(d => d.value > 0);
    if (redSexData.length) await drawDonut(redSexMount, redSexData);
    else redSexMount.innerHTML = '<p class="text-dim">No data</p>';
  }

  const yelSexMount = container.querySelector('#chart-sex-yellow');
  if (yelSexMount) {
    const yelSexData = [{ label: 'M', value: yelMale }, { label: 'F', value: yelFemale }, { label: 'U', value: yelUnknown }].filter(d => d.value > 0);
    if (yelSexData.length) await drawDonut(yelSexMount, yelSexData);
    else yelSexMount.innerHTML = '<p class="text-dim">No data</p>';
  }

  // ── Subject Categories (FBI subjects[] field — world only, rendered as table) ──
  const subjectMount = container.querySelector('#chart-subjects');
  if (subjectMount && !iso2) {
    const subjectCounts = {};
    fbiItems.forEach(item => {
      (item.subjects || []).forEach(s => { if (s) subjectCounts[s] = (subjectCounts[s] || 0) + 1; });
    });
    const subjectData = Object.entries(subjectCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([label, value]) => ({ label, value }));
    if (subjectData.length) {
      const total = subjectData.reduce((sum, d) => sum + d.value, 0);
      const rows = subjectData.map((d, i) => {
        const pct = total > 0 ? ((d.value / total) * 100).toFixed(1) : '0.0';
        return `<tr>
          <td style="color:var(--color-text-muted);padding-right:8px;font-size:10px">${i + 1}</td>
          <td style="padding-right:12px">${escapeHtml(d.label)}</td>
          <td class="security-table-num" style="color:var(--color-primary)">${d.value}</td>
          <td class="security-table-num" style="color:var(--color-text-muted)">${pct}%</td>
        </tr>`;
      }).join('');
      subjectMount.innerHTML = `
        <table class="security-table" style="font-size:11px">
          <thead><tr>
            <th style="width:24px">#</th>
            <th>SUBJECT CATEGORY</th>
            <th style="text-align:right;padding-right:16px">COUNT</th>
            <th style="text-align:right;padding-right:16px">%</th>
          </tr></thead>
          <tbody>${rows}</tbody>
          <tfoot><tr class="security-table-total">
            <td></td><td>TOTAL</td>
            <td class="security-table-num">${total}</td>
            <td class="security-table-num">100%</td>
          </tr></tfoot>
        </table>`;
    } else {
      subjectMount.innerHTML = '<p class="text-dim">No subject data</p>';
    }
  }

  // ── Person Classification (FBI person_classification → donut) ──
  const classMount = container.querySelector('#chart-person-class');
  if (classMount && !iso2) {
    const classData = countByKey(fbiItems, 'classification').filter(d => d.label && d.label !== 'UNKNOWN');
    if (classData.length) await drawDonut(classMount, classData);
    else classMount.innerHTML = '<p class="text-dim">No classification data</p>';
  }

  // ── Top Nationalities: FBI + Interpol Red + Interpol Yellow (world only) ──
  if (!iso2) {
    // FBI nationality top 10
    const natFbiMount = container.querySelector('#chart-nat-fbi');
    if (natFbiMount) {
      // Convert FBI adjective nationalities → ISO2 for consistent display
      const natIso2Counts = {};
      fbiItems.forEach(item => {
        const iso2code = fbiNatToIso2(item.nationality);
        if (iso2code) natIso2Counts[iso2code] = (natIso2Counts[iso2code] || 0) + 1;
      });
      const natData = topN(
        Object.entries(natIso2Counts).sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value })),
        10,
      );
      if (natData.length) await drawBar(natFbiMount, natData, { horizontal: true });
      else natFbiMount.innerHTML = '<p class="text-dim">No nationality data</p>';
    }

    // Interpol Red + Yellow nationality top 10 from server cache
    const natRedMount    = container.querySelector('#chart-nat-red');
    const natYellowMount = container.querySelector('#chart-nat-yellow');
    if (natRedMount || natYellowMount) {
      try {
        const natCache = await getInterpolNationality();
        const rows = natCache.rows || [];

        if (natRedMount) {
          const redData = topN(
            rows.filter(r => r.notice_type === 'red' && !r.error && r.total > 0)
                .sort((a, b) => b.total - a.total)
                .map(r => ({ label: r.iso2, value: r.total })),
            10,
          );
          if (redData.length) await drawBar(natRedMount, redData, { horizontal: true });
          else natRedMount.innerHTML = '<p class="text-dim">No data</p>';
        }

        if (natYellowMount) {
          const yelData = topN(
            rows.filter(r => r.notice_type === 'yellow' && !r.error && r.total > 0)
                .sort((a, b) => b.total - a.total)
                .map(r => ({ label: r.iso2, value: r.total })),
            10,
          );
          if (yelData.length) await drawBar(natYellowMount, yelData, { horizontal: true });
          else natYellowMount.innerHTML = '<p class="text-dim">No data</p>';
        }
      } catch {
        if (natRedMount)    natRedMount.innerHTML    = '<p class="text-dim">Cache unavailable</p>';
        if (natYellowMount) natYellowMount.innerHTML = '<p class="text-dim">Cache unavailable</p>';
      }
    }
  }
}

async function buildCrimeCharts(container, crimeStats) {
  if (!crimeStats) {
    ['#chart-homicide', '#chart-trafficking', '#chart-drugs'].forEach(id => {
      const el = container.querySelector(id);
      if (el) el.innerHTML = '<p class="text-dim">Crime stats data not available. Run: npm run convert-data</p>';
    });
    return;
  }

  // Homicide line chart — top 8 countries by latest value
  const homicideMount = container.querySelector('#chart-homicide');
  if (homicideMount) {
    const homicideRecords = crimeStats.homicide || [];
    // Group by country (iso2), get latest, pick top N
    const byCountry = {};
    homicideRecords.forEach(r => {
      if (!r.country || !r.year || !r.value) return;
      const key = r.iso2 || r.country;
      if (!byCountry[key]) byCountry[key] = { label: r.country, data: [] };
      byCountry[key].data.push({ year: r.year, value: r.value });
    });
    const allSeries = Object.values(byCountry).map(s => ({
      ...s,
      data: s.data.sort((a, b) => a.year - b.year),
      latest: s.data[s.data.length - 1]?.value || 0,
    }));
    const top = allSeries.sort((a, b) => b.latest - a.latest).slice(0, 8);
    if (top.length) await drawLine(homicideMount, top, { yLabel: 'per 100k' });
    else homicideMount.innerHTML = '<p class="text-dim">No homicide data loaded</p>';
  }

  // Human trafficking bar
  const traffMount = container.querySelector('#chart-trafficking');
  if (traffMount) {
    const records = crimeStats.human_trafficking || [];
    const byCountry = {};
    records.forEach(r => {
      if (!r.country || !r.value) return;
      const key = r.iso3 || r.country;
      if (!byCountry[key] || byCountry[key].value < r.value) {
        byCountry[key] = { label: r.country, value: r.value };
      }
    });
    const sorted = Object.values(byCountry).sort((a, b) => b.value - a.value).slice(0, 15);
    if (sorted.length) await drawBar(traffMount, sorted, { horizontal: true });
    else traffMount.innerHTML = '<p class="text-dim">No trafficking data loaded</p>';
  }

  // Drug crimes — regional line
  const drugsMount = container.querySelector('#chart-drugs');
  if (drugsMount) {
    const records = crimeStats.drug_crimes || [];
    const byRegion = {};
    records.forEach(r => {
      const region = r.region || r.subregion || r.country;
      const year   = r.year;
      if (!region || !year || !r.value) return;
      if (!byRegion[region]) byRegion[region] = { label: region, data: [] };
      byRegion[region].data.push({ year, value: r.value });
    });
    const series = Object.values(byRegion)
      .map(s => ({ ...s, data: s.data.sort((a, b) => a.year - b.year) }))
      .filter(s => s.data.length > 1)
      .slice(0, 8);
    // Drug crimes section is now handled by buildDrugSection / updateDrugSection
  }
}

// ── Drug Use & Crimes Section ─────────────────────────────────
// State for the drug section (closure per mount)
let _drugCtx = null; // { container, crimeStats, natPrevalence, iso2, iso3, countryName, unodcInfo, activeTab }

function initDrugSection(container, crimeStats, natPrevalence = {}) {
  _drugCtx = { container, crimeStats, natPrevalence, iso2: null, iso3: null, countryName: null, unodcInfo: null, activeTab: 'prevalence' };

  // Wire up tab buttons
  container.querySelectorAll('.drug-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      container.querySelectorAll('.drug-tab').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      _drugCtx.activeTab = btn.dataset.tab;
      container.querySelectorAll('.drug-pane').forEach(p => { p.style.display = 'none'; });
      const pane = container.querySelector(`#drug-pane-${_drugCtx.activeTab}`);
      if (pane) { pane.style.display = ''; }
      renderDrugActivePane();
    });
  });

  renderDrugActivePane();
}

async function updateDrugSection(iso2, iso3, countryName, unodcInfo) {
  if (!_drugCtx) return;
  _drugCtx.iso2        = iso2;
  _drugCtx.iso3        = iso3;
  _drugCtx.countryName = countryName;
  _drugCtx.unodcInfo   = unodcInfo;
  renderDrugActivePane();
}

function renderDrugActivePane() {
  if (!_drugCtx) return;
  const { container, activeTab } = _drugCtx;
  const pane = container.querySelector(`#drug-pane-${activeTab}`);
  if (!pane) return;

  const statusEl = container.querySelector('#drugs-status');
  const titleEl  = container.querySelector('#drugs-title');
  const ctx      = _drugCtx;
  const label    = ctx.countryName ? ctx.countryName.toUpperCase() : 'WORLD';
  const _drugsTitle = `DRUG USE AND CRIMES — ${label}`;
  if (titleEl) { titleEl.dataset.scramble = _drugsTitle; scramble(titleEl, _drugsTitle, { duration: 600 }); }

  switch (activeTab) {
    case 'prevalence': renderPrevalencePane(pane, ctx); break;
    case 'trends':     renderTrendsPane(pane, ctx);     break;
    case 'seizures':   renderSeizuresPane(pane, ctx);   break;
    case 'labs':       renderLabsPane(pane, ctx);       break;
    case 'crimes':     renderCrimesPane(pane, ctx);     break;
  }
  if (statusEl) { statusEl.textContent = 'LOADED'; statusEl.className = 'module__status'; }
}

// ── Shared helpers ─────────────────────────────────────────────

function drugEl(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}

function drugSelect(id, label, options, currentVal, onChange) {
  const wrap  = drugEl('div', 'drug-ctrl');
  const lbl   = drugEl('label', 'drug-ctrl__label', label);
  lbl.htmlFor = id;
  const sel   = drugEl('select', 'drug-ctrl__select');
  sel.id      = id;
  options.forEach(([val, txt]) => {
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = txt;
    if (val === currentVal || txt === currentVal) opt.selected = true;
    sel.appendChild(opt);
  });
  sel.addEventListener('change', () => onChange(sel.value));
  wrap.appendChild(lbl);
  wrap.appendChild(sel);
  return { wrap, select: sel };
}

function drugTable(headers, rows, opts = {}) {
  const wrap  = drugEl('div', 'drug-table-wrap');
  const tbl   = drugEl('table', 'drug-table');
  if (opts.maxHeight) { wrap.style.maxHeight = opts.maxHeight; wrap.style.overflowY = 'auto'; }
  const thead = document.createElement('thead');
  const tr    = document.createElement('tr');
  headers.forEach(h => { const th = document.createElement('th'); th.textContent = h; tr.appendChild(th); });
  thead.appendChild(tr);
  tbl.appendChild(thead);
  const tbody = document.createElement('tbody');
  rows.forEach(row => {
    const tr2 = document.createElement('tr');
    row.forEach((cell, i) => {
      const td = document.createElement('td');
      td.textContent = cell ?? '—';
      if (opts.numCols && opts.numCols.includes(i)) td.className = 'drug-table__num';
      tr2.appendChild(td);
    });
    tbody.appendChild(tr2);
  });
  tbl.appendChild(tbody);
  wrap.appendChild(tbl);
  return wrap;
}

/**
 * Format a number, falling back to 3-significant-digit notation when
 * fixed-decimal rounding would produce an uninformative "0.0" / "0.00".
 */
function fmtSmart(v, decimals = 2) {
  if (v == null || isNaN(+v)) return '—';
  const n = Number(v);
  if (n === 0) return '0';
  if (parseFloat(n.toFixed(decimals)) === 0) {
    // Non-zero but rounds to zero — show 3 significant digits
    return parseFloat(n.toPrecision(3)).toString();
  }
  return n.toFixed(decimals);
}

function fmtNum(v, decimals = 0) {
  if (v == null) return '—';
  const n = Number(v);
  if (isNaN(n)) return '—';
  if (n === 0) return '0';
  if (decimals > 0 && parseFloat(n.toFixed(decimals)) === 0) {
    return parseFloat(n.toPrecision(3)).toString();
  }
  return n.toLocaleString('en-US', { maximumFractionDigits: decimals, minimumFractionDigits: decimals });
}

// ── 1. Prevalence ──────────────────────────────────────────────
function renderPrevalencePane(pane, ctx) {
  pane.innerHTML = '';
  const { crimeStats, natPrevalence, iso3, unodcInfo } = ctx;
  const records = crimeStats?.drug_prevalence || [];
  if (!records.length) { pane.innerHTML = '<p class="text-dim">No prevalence data available</p>'; return; }

  // Parse indicator: "Drug Type\nEstimate\nMeasure"
  function parseInd(ind) {
    const parts = ind.split('\n');
    return { drug: parts[0]?.trim() || '', estimate: parts[1]?.trim() || '', measure: parts[2]?.trim() || '' };
  }

  // Build structured data for a set of rows: { drug → { best, lower, upper, bestPct, lowerPct, upperPct } }
  function buildDrugMap(rows) {
    const map = {};
    rows.forEach(r => {
      const { drug, estimate, measure } = parseInd(r.indicator);
      if (!drug) return;
      if (!map[drug]) map[drug] = {};
      const isPct = measure.toLowerCase().includes('percentage');
      const key = `${estimate.toLowerCase().replace(/\s+/g, '_')}${isPct ? '_pct' : ''}`;
      map[drug][key] = r.value;
    });
    return map;
  }

  function renderRegionTable(title, rows) {
    const drugMap = buildDrugMap(rows);
    if (!Object.keys(drugMap).length) return null;
    const section = drugEl('div', 'drug-subsection');
    if (title) section.appendChild(drugEl('h4', 'drug-subsection__title', title));
    const tableRows = Object.entries(drugMap).map(([drug, d]) => {
      const best  = d['best_estimate_pct'];
      const lo    = d['lower_pct'];
      const hi    = d['upper_pct'];
      const range = (lo != null && hi != null) ? `${fmtNum(lo,1)}–${fmtNum(hi,1)}%` : '—';
      const bestN = d['best_estimate'];
      return [drug, best != null ? fmtNum(best,1) + '%' : '—', range, bestN != null ? fmtNum(bestN) + 'K' : '—'];
    });
    section.appendChild(drugTable(['Drug Type', 'Best Est. (%)', 'Range', 'Users (thousands)'], tableRows, { numCols: [1, 2, 3] }));
    return section;
  }

  if (!iso3) {
    // ── World view: global estimates table only (no bar chart) ──
    const globalRows = records.filter(r => r.region === 'GLOBAL ESTIMATE');
    const section = renderRegionTable('GLOBAL ESTIMATES', globalRows);
    if (section) pane.appendChild(section);
    else pane.innerHTML = '<p class="text-dim">No global prevalence data available</p>';

  } else {
    // ── Country view ──

    // 1. National data table (top — most useful)
    const DRUG_LABELS = {
      cannabis:               'Cannabis',
      opioids:                'Opioids',
      opiates:                'Opiates',
      cocaine:                'Cocaine',
      amphetamine:            'Amphetamine',
      prescription_stimulants:'Prescription Stimulants',
      ecstasy:                'Ecstasy',
      prescription_opioids:   'Prescription Opioids',
    };

    // Find country name variants for matching (nat prevalence uses country names, not ISO codes)
    const countryName = ctx.countryName || '';
    const natRows = [];
    for (const [drugKey, label] of Object.entries(DRUG_LABELS)) {
      const drugData = natPrevalence?.[drugKey] || [];
      // Match by country name (case-insensitive partial match)
      const countryRows = drugData.filter(r =>
        r.country && countryName &&
        (r.country.toLowerCase() === countryName.toLowerCase() ||
         r.country.toLowerCase().includes(countryName.toLowerCase()) ||
         countryName.toLowerCase().includes(r.country.toLowerCase()))
      );
      if (!countryRows.length) continue;
      // Use the most recent year with a non-null best estimate
      const withBest = countryRows.filter(r => r.best != null).sort((a, b) => b.year - a.year);
      const row = withBest[0] || countryRows.sort((a, b) => b.year - a.year)[0];
      if (!row) continue;
      const range = (row.low != null && row.high != null)
        ? `${fmtNum(row.low, 1)}–${fmtNum(row.high, 1)}%`
        : '—';
      natRows.push([label, row.year, row.age || '—', row.best != null ? fmtNum(row.best, 2) + '%' : '—', range]);
    }

    if (natRows.length) {
      const natSection = drugEl('div', 'drug-subsection');
      natSection.appendChild(drugEl('h4', 'drug-subsection__title', `NATIONAL DATA — ${countryName.toUpperCase()}`));
      natSection.appendChild(drugTable(
        ['Drug Group', 'Year', 'Age', 'Best Est. (%)', 'Range'],
        natRows,
        { numCols: [3, 4] }
      ));
      pane.appendChild(natSection);
    }

    // 2. Regional / subregional UNODC estimates
    const regName = unodcInfo?.region             || '';
    const subName = unodcInfo?.subregion           || '';
    const intName = unodcInfo?.intermediateRegion  || '';

    const regionRows    = regName ? records.filter(r => r.region === regName) : [];
    const subregionRows = subName && subName !== regName ? records.filter(r => r.region === subName) : [];
    const interRows     = intName && intName !== subName ? records.filter(r => r.region === intName) : [];

    const s1 = renderRegionTable(`REGION: ${regName}`, regionRows);
    if (s1) pane.appendChild(s1);
    const s2 = renderRegionTable(`SUBREGION: ${subName}`, subregionRows);
    if (s2) pane.appendChild(s2);
    const s3 = renderRegionTable(`AREA: ${intName}`, interRows);
    if (s3) pane.appendChild(s3);

    if (!natRows.length && !regionRows.length && !subregionRows.length && !interRows.length) {
      pane.innerHTML = '<p class="text-dim">No prevalence data found for this country</p>';
    }
  }
}

// ── 2. Trends ─────────────────────────────────────────────────
function renderTrendsPane(pane, ctx) {
  pane.innerHTML = '';
  const { crimeStats, iso3 } = ctx;
  const records = crimeStats?.drug_trends || [];
  if (!records.length) { pane.innerHTML = '<p class="text-dim">No trends data available</p>'; return; }

  const years     = [...new Set(records.map(r => r.year))].sort((a,b)=>b-a);
  const drugGroups= [...new Set(records.map(r => r.drugGroup))].sort();

  const state = { year: years[0], drugGroup: 'Any drug' };

  const controls = drugEl('div', 'drug-controls');

  const yearCtrl = drugSelect('trend-year', 'Year:', years.map(y => [y, y]), state.year, v => {
    state.year = +v;
    rebuild();
  });

  let groupCtrl = null;
  if (iso3) {
    const actualGroups = [...new Set(records.filter(r => r.iso3 === iso3).map(r => r.drugGroup))].sort();
    groupCtrl = drugSelect('trend-group', 'Drug Group:', actualGroups.map(g => [g, g]), state.drugGroup, v => {
      state.drugGroup = v;
      rebuild();
    });
  }

  controls.appendChild(yearCtrl.wrap);
  if (groupCtrl) controls.appendChild(groupCtrl.wrap);
  pane.appendChild(controls);

  const content = drugEl('div', 'drug-content');
  pane.appendChild(content);

  function rebuild() {
    content.innerHTML = '';
    if (!iso3) {
      // World: Any drug rows for selected year, alphabetical by country
      const rows = records
        .filter(r => r.year === state.year && r.drugGroup === 'Any drug')
        .sort((a,b) => a.country.localeCompare(b.country));
      if (!rows.length) { content.innerHTML = '<p class="text-dim">No data for selection</p>'; return; }
      const tableRows = rows.map(r => [r.country, r.iso3, r.drug, r.overall, r.age0_17, r.age18_24, r.age25plus]);
      content.appendChild(drugTable(['Country', 'ISO3', 'Drug', 'Overall', '0–17', '18–24', '25+'], tableRows, { maxHeight: '360px', numCols: [] }));
    } else {
      // Country: filter by iso3 + year + drug group
      const rows = records
        .filter(r => r.iso3 === iso3 && r.year === state.year && r.drugGroup === state.drugGroup)
        .sort((a,b) => a.drug.localeCompare(b.drug));
      if (!rows.length) { content.innerHTML = '<p class="text-dim">No data for selection</p>'; return; }
      const tableRows = rows.map(r => [r.drug, r.overall, r.age0_17, r.age18_24, r.age25plus]);
      content.appendChild(drugTable(['Drug', 'Overall', '0–17', '18–24', '25+'], tableRows, { maxHeight: '360px', numCols: [] }));
    }
  }

  rebuild();
}

// ── 3. Seizures ───────────────────────────────────────────────
function renderSeizuresPane(pane, ctx) {
  pane.innerHTML = '';
  const { crimeStats, iso3 } = ctx;
  const records = crimeStats?.drug_seizures || [];
  if (!records.length) { pane.innerHTML = '<p class="text-dim">No seizures data available</p>'; return; }

  const years  = [...new Set(records.map(r => r.year))].sort((a,b)=>b-a);

  if (!iso3) {
    // World: year selector → totals by country for all drugs
    const state = { year: years[0] };
    const controls = drugEl('div', 'drug-controls');
    const yearCtrl = drugSelect('seiz-year', 'Year:', years.map(y => [y, y]), state.year, v => {
      state.year = +v;
      rebuild();
    });
    controls.appendChild(yearCtrl.wrap);
    pane.appendChild(controls);
    const content = drugEl('div', 'drug-content');
    pane.appendChild(content);

    function rebuild() {
      content.innerHTML = '';
      const totals = {};
      records.filter(r => r.year === state.year && r.kilograms != null).forEach(r => {
        if (!totals[r.iso3]) totals[r.iso3] = { country: r.country, kg: 0 };
        totals[r.iso3].kg += r.kilograms;
      });
      const rows = Object.values(totals).sort((a,b)=>b.kg-a.kg);
      if (!rows.length) { content.innerHTML = '<p class="text-dim">No data for selection</p>'; return; }
      const tableRows = rows.map(r => [r.country, fmtNum(r.kg, 1)]);
      content.appendChild(drugTable(['Country', 'Total (kg)'], tableRows, { maxHeight: '360px', numCols: [1] }));
    }
    rebuild();
  } else {
    // Country: drug group → subgroup → drug selectors → line chart + table
    const ctryRecords = records.filter(r => r.iso3 === iso3);
    if (!ctryRecords.length) { pane.innerHTML = `<p class="text-dim">No seizures data for this country</p>`; return; }

    const groups    = [...new Set(ctryRecords.map(r => r.drugGroup))].sort();
    const state     = { drugGroup: groups[0], drugSubGroup: '', drugName: '' };

    const controls  = drugEl('div', 'drug-controls');
    pane.appendChild(controls);
    const content   = drugEl('div', 'drug-content');
    pane.appendChild(content);

    function getSubGroups() {
      return [...new Set(ctryRecords.filter(r => r.drugGroup === state.drugGroup).map(r => r.drugSubGroup))].sort();
    }
    function getDrugNames() {
      return [...new Set(ctryRecords.filter(r => r.drugGroup === state.drugGroup && (state.drugSubGroup === '' || r.drugSubGroup === state.drugSubGroup)).map(r => r.drugName))].sort();
    }

    function rebuildControls() {
      controls.innerHTML = '';
      const grpCtrl = drugSelect('seiz-group', 'Drug Group:', groups.map(g => [g, g]), state.drugGroup, v => {
        state.drugGroup = v; state.drugSubGroup = ''; state.drugName = '';
        rebuildControls(); rebuildContent();
      });

      const subs = getSubGroups();
      const subCtrl = drugSelect('seiz-sub', 'Subgroup:', [['', 'All'], ...subs.map(s=>[s,s])], state.drugSubGroup, v => {
        state.drugSubGroup = v; state.drugName = '';
        rebuildControls(); rebuildContent();
      });

      const drugs = getDrugNames();
      const drugCtrl = drugSelect('seiz-drug', 'Drug:', [['', 'All'], ...drugs.map(d=>[d,d])], state.drugName, v => {
        state.drugName = v;
        rebuildContent();
      });

      controls.appendChild(grpCtrl.wrap);
      controls.appendChild(subCtrl.wrap);
      controls.appendChild(drugCtrl.wrap);
    }

    function rebuildContent() {
      content.innerHTML = '';
      const filtered = ctryRecords.filter(r =>
        r.drugGroup === state.drugGroup &&
        (state.drugSubGroup === '' || r.drugSubGroup === state.drugSubGroup) &&
        (state.drugName     === '' || r.drugName     === state.drugName)
      );
      // Aggregate by year
      const byYear = {};
      filtered.forEach(r => {
        if (!byYear[r.year]) byYear[r.year] = 0;
        if (r.kilograms != null) byYear[r.year] += r.kilograms;
      });
      const yearEntries = Object.entries(byYear).sort((a,b)=>+b[0]-+a[0]);
      if (!yearEntries.length) { content.innerHTML = '<p class="text-dim">No data for selection</p>'; return; }

      // Line chart
      const pts = yearEntries.map(([y,v]) => ({ year: +y, value: v })).sort((a,b)=>a.year-b.year);
      if (pts.length >= 2) {
        const chartWrap = drugEl('div', 'drug-chart-wrap');
        content.appendChild(chartWrap);
        drawLine(chartWrap, [{ label: state.drugName || state.drugSubGroup || state.drugGroup, data: pts }], { yLabel: 'kg', curve: 'linear' });
      }

      const tableRows = yearEntries.map(([y, v]) => [y, fmtNum(v, 1)]);
      content.appendChild(drugTable(['Year', 'Total (kg)'], tableRows, { numCols: [1] }));
    }

    rebuildControls();
    rebuildContent();
  }
}

// ── 4. Clandestine Labs ───────────────────────────────────────
function renderLabsPane(pane, ctx) {
  pane.innerHTML = '';
  const { crimeStats, iso3 } = ctx;
  const records = crimeStats?.drug_labs || [];
  if (!records.length) { pane.innerHTML = '<p class="text-dim">No clandestine labs data available</p>'; return; }

  const years = [...new Set(records.map(r => r.year))].sort((a,b)=>b-a);

  if (!iso3) {
    // World: year selector → table all countries 'All substances' desc
    const state = { year: years[0] };
    const controls = drugEl('div', 'drug-controls');
    const yearCtrl = drugSelect('labs-year', 'Year:', years.map(y=>[y,y]), state.year, v => {
      state.year = +v; rebuild();
    });
    controls.appendChild(yearCtrl.wrap);
    pane.appendChild(controls);
    const content = drugEl('div', 'drug-content');
    pane.appendChild(content);

    function rebuild() {
      content.innerHTML = '';
      const rows = records
        .filter(r => r.year === state.year && r.endProduct === 'All substances' && r.calculatedTotal != null)
        .sort((a,b) => b.calculatedTotal - a.calculatedTotal);
      if (!rows.length) { content.innerHTML = '<p class="text-dim">No data for selection</p>'; return; }
      const tableRows = rows.map(r => [r.country, r.iso3, fmtNum(r.calculatedTotal)]);
      content.appendChild(drugTable(['Country', 'ISO3', 'Labs Detected'], tableRows, { maxHeight: '360px', numCols: [2] }));
    }
    rebuild();
  } else {
    // Country: line chart 'All substances' by year + table by year + end product
    const ctryRecords = records.filter(r => r.iso3 === iso3);
    if (!ctryRecords.length) { pane.innerHTML = '<p class="text-dim">No labs data for this country</p>'; return; }

    // Line chart for 'All substances'
    const allSubRecords = ctryRecords.filter(r => r.endProduct === 'All substances' && r.calculatedTotal != null);
    if (allSubRecords.length >= 2) {
      const pts = allSubRecords.map(r => ({ year: r.year, value: r.calculatedTotal })).sort((a,b)=>a.year-b.year);
      const chartWrap = drugEl('div', 'drug-chart-wrap');
      pane.appendChild(chartWrap);
      drawLine(chartWrap, [{ label: 'All substances', data: pts }], { yLabel: 'labs', curve: 'linear' });
    }

    // Table: year + end product
    const tableRows = ctryRecords
      .sort((a,b) => b.year - a.year || a.endProduct.localeCompare(b.endProduct))
      .map(r => [r.year, r.endProduct, r.calculatedTotal != null ? fmtNum(r.calculatedTotal) : '—']);
    pane.appendChild(drugTable(['Year', 'End Product', 'Labs Detected'], tableRows, { maxHeight: '360px', numCols: [2] }));
  }
}

// ── 5. Drug-Related Crime ─────────────────────────────────────
function renderCrimesPane(pane, ctx) {
  pane.innerHTML = '';
  const { crimeStats, iso3 } = ctx;
  const records = crimeStats?.drug_crimes || [];
  if (!records.length) { pane.innerHTML = '<p class="text-dim">No drug crime data available</p>'; return; }

  const years        = [...new Set(records.map(r => r.year))].sort((a,b)=>b-a);
  const offenseTypes = [...new Set(records.map(r => r.offenseType))].sort();

  if (!iso3) {
    // World: year + offense type → table of countries with 'Any Illicit drugs', desc by calculatedTotal
    const state = { year: years[0], offenseType: offenseTypes[0] };
    const controls = drugEl('div', 'drug-controls');
    const yearCtrl = drugSelect('crime-year', 'Year:', years.map(y=>[y,y]), state.year, v => {
      state.year = +v; rebuild();
    });
    const typeCtrl = drugSelect('crime-type', 'Offense Type:', offenseTypes.map(t=>[t,t]), state.offenseType, v => {
      state.offenseType = v; rebuild();
    });
    controls.appendChild(yearCtrl.wrap);
    controls.appendChild(typeCtrl.wrap);
    pane.appendChild(controls);
    const content = drugEl('div', 'drug-content');
    pane.appendChild(content);

    function rebuild() {
      content.innerHTML = '';
      const rows = records
        .filter(r => r.year === state.year && r.offenseType === state.offenseType && r.drug === 'Any Illicit drugs')
        .sort((a,b) => (b.calculatedTotal ?? b.reportedTotal ?? -1) - (a.calculatedTotal ?? a.reportedTotal ?? -1));
      if (!rows.length) { content.innerHTML = '<p class="text-dim">No data for selection</p>'; return; }
      const tableRows = rows.map(r => [r.country, r.iso3, fmtNum(r.calculatedTotal), fmtNum(r.reportedTotal)]);
      content.appendChild(drugTable(['Country', 'ISO3', 'Calculated Total', 'Reported Total'], tableRows, { maxHeight: '360px', numCols: [2,3] }));
    }
    rebuild();
  } else {
    // Country: offense type + drug selectors → table by year desc + line chart
    const ctryRecords = records.filter(r => r.iso3 === iso3);
    if (!ctryRecords.length) { pane.innerHTML = '<p class="text-dim">No drug crime data for this country</p>'; return; }

    const ctryOffenses = [...new Set(ctryRecords.map(r => r.offenseType))].sort();
    const ctryDrugs    = [...new Set(ctryRecords.map(r => r.drug))].sort();
    const state = { offenseType: ctryOffenses[0], drug: 'Any Illicit drugs' };

    const controls = drugEl('div', 'drug-controls');
    pane.appendChild(controls);
    const content = drugEl('div', 'drug-content');
    pane.appendChild(content);

    function rebuildControls() {
      controls.innerHTML = '';
      const typeCtrl = drugSelect('crime-c-type', 'Offense Type:', ctryOffenses.map(t=>[t,t]), state.offenseType, v => {
        state.offenseType = v; rebuildContent();
      });
      const drugCtrl = drugSelect('crime-c-drug', 'Drug:', ctryDrugs.map(d=>[d,d]), state.drug, v => {
        state.drug = v; rebuildContent();
      });
      controls.appendChild(typeCtrl.wrap);
      controls.appendChild(drugCtrl.wrap);
    }

    function rebuildContent() {
      content.innerHTML = '';
      const filtered = ctryRecords
        .filter(r => r.offenseType === state.offenseType && r.drug === state.drug)
        .sort((a,b) => b.year - a.year);
      if (!filtered.length) { content.innerHTML = '<p class="text-dim">No data for selection</p>'; return; }

      // Line chart for 'Any Illicit drugs' if ≥4 data points
      const anyDrug = ctryRecords
        .filter(r => r.offenseType === state.offenseType && r.drug === 'Any Illicit drugs' && r.calculatedTotal != null)
        .sort((a,b) => a.year - b.year);
      if (anyDrug.length >= 4) {
        const pts = anyDrug.map(r => ({ year: r.year, value: r.calculatedTotal }));
        const chartWrap = drugEl('div', 'drug-chart-wrap');
        content.appendChild(chartWrap);
        drawLine(chartWrap, [{ label: 'Any Illicit Drugs', data: pts }], { yLabel: 'cases', curve: 'linear' });
      }

      const tableRows = filtered.map(r => [r.year, fmtNum(r.calculatedTotal), fmtNum(r.reportedTotal)]);
      content.appendChild(drugTable(['Year', 'Calculated Total', 'Reported Total'], tableRows, { numCols: [1,2] }));
    }

    rebuildControls();
    rebuildContent();
  }
}

// ── Sexual & Violent Crimes Section ──────────────────────────

let _svcCtx = null;

function _svcPreprocess(rows) {
  const GBR_SUB = new Set(['GBR_E_W', 'GBR_NI', 'GBR_S']);
  const normalized = rows.map(r => {
    if (r.iso3 === 'XKX') return { ...r, country: 'Kosovo' };
    if (r.iso3 === 'PSE') return { ...r, country: 'Palestine' };
    return r;
  });
  const nonUK   = normalized.filter(r => !GBR_SUB.has(r.iso3));
  const ukRows  = normalized.filter(r => GBR_SUB.has(r.iso3));
  if (!ukRows.length) return rows;

  // Key without unit — used to look up incident counts for rate rows
  const baseKey = r => `${r.indicator}|${r.dimension}|${r.category}|${r.sex}|${r.year}`;
  const fullKey = r => `${baseKey(r)}|${r.unit}`;

  // Build count lookup per sub-country: baseKey → { iso3 → count }
  const countLookup = {};
  ukRows.filter(r => r.unit === 'Counts').forEach(r => {
    const k = baseKey(r);
    if (!countLookup[k]) countLookup[k] = {};
    countLookup[k][r.iso3] = (countLookup[k][r.iso3] || 0) + r.value;
  });

  // Merge all GBR sub-country rows into one GBR row per fullKey
  const ukMap = {};
  ukRows.forEach(r => {
    const k = fullKey(r);
    if (!ukMap[k]) ukMap[k] = { ...r, iso3: 'GBR', country: 'United Kingdom', value: 0, _wNum: 0, _wDen: 0, _sum: 0, _n: 0 };
    if (r.unit === 'Counts') {
      ukMap[k].value += (r.value ?? 0);
    } else {
      // Rate per 100,000: weighted by incident count so combined rate = total_count / total_pop * 100k
      // weight formula: rate = sum(count_i) / sum(count_i / rate_i)
      const rateI  = r.value ?? 0;
      const countI = countLookup[baseKey(r)]?.[r.iso3] ?? 0;
      if (r.unit === 'Rate per 100,000 population' && countI > 0 && rateI > 0) {
        ukMap[k]._wNum += countI;
        ukMap[k]._wDen += countI / rateI;
      }
      // Fallback sum for Per cent / other non-Count units
      ukMap[k]._sum += rateI;
      ukMap[k]._n   += 1;
    }
  });

  const ukMerged = Object.values(ukMap).map(r => {
    const out = { ...r };
    if (r.unit !== 'Counts') {
      if (r.unit === 'Rate per 100,000 population' && r._wDen > 0) {
        out.value = r._wNum / r._wDen;
      } else {
        out.value = r._n > 0 ? r._sum / r._n : 0;
      }
    }
    delete out._wNum; delete out._wDen; delete out._sum; delete out._n;
    return out;
  });

  return [...nonUK, ...ukMerged];
}

function _svcCatsFor(data, indicator) {
  return [...new Set(data.filter(r => r.indicator === indicator).map(r => r.category))].filter(Boolean).sort();
}

function _svcAvailYears(data, indicator, category, unit) {
  return [...new Set(
    data.filter(r => r.indicator === indicator && r.category === category && r.unit === unit && r.value != null)
      .map(r => r.year)
  )].sort((a, b) => a - b);
}

function initSvcSection(container, crimeStats) {
  const raw  = crimeStats?.violent_crime || [];
  const data = _svcPreprocess(raw);
  const allInds = [...new Set(data.map(r => r.indicator))].filter(Boolean);

  // Dimension → indicators mapping (matches UNODC CSV 'Dimension' column)
  const DIM_INDS = {
    'by type of offence':             ['Violent offences'],
    'by relationship to perpetrator': ['Victims of serious assault', 'Victims of sexual violence'],
  };

  const initDim  = 'by type of offence';
  const dimInds  = (DIM_INDS[initDim] || []).filter(i => allInds.includes(i));
  const initInd  = dimInds.includes('Violent offences') ? 'Violent offences' : (dimInds[0] || '');
  const initCats   = _svcCatsFor(data, initInd);
  const initCat    = initCats.includes('Serious assault') ? 'Serious assault' : (initCats[0] || '');
  const initUnit   = 'Rate per 100,000 population';
  const availYears = _svcAvailYears(data, initInd, initCat, initUnit);
  const initYear   = availYears.length ? availYears[availYears.length - 1] : 2022;

  _svcCtx = {
    container, data,
    iso3: null, countryName: null,
    dimension: initDim,
    indicator: initInd, category: initCat, unit: initUnit,
    activeSexes: new Set(['Total']),
    year: initYear,
  };

  // Dimension select — cascades to indicator and category
  const dimSel = container.querySelector('#svc-dimension');
  if (dimSel) {
    dimSel.value = initDim;
    dimSel.addEventListener('change', () => {
      _svcCtx.dimension = dimSel.value;
      const inds = (DIM_INDS[_svcCtx.dimension] || []).filter(i => allInds.includes(i));
      _svcCtx.indicator = inds[0] || '';
      const indSelEl = container.querySelector('#svc-indicator');
      if (indSelEl) {
        indSelEl.innerHTML = inds.map(i =>
          `<option value="${escapeHtml(i)}">${escapeHtml(i)}</option>`
        ).join('');
        indSelEl.value = _svcCtx.indicator;
      }
      const cats = _svcCatsFor(_svcCtx.data, _svcCtx.indicator);
      _svcCtx.category = cats[0] || '';
      const catSelEl = container.querySelector('#svc-category');
      if (catSelEl) {
        catSelEl.innerHTML = cats.map(c =>
          `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`
        ).join('');
        catSelEl.value = _svcCtx.category;
      }
      renderSvcPane();
    });
  }

  const indSel = container.querySelector('#svc-indicator');
  if (indSel) {
    indSel.innerHTML = dimInds.map(i =>
      `<option value="${escapeHtml(i)}"${i === initInd ? ' selected' : ''}>${escapeHtml(i)}</option>`
    ).join('');
    indSel.addEventListener('change', () => {
      _svcCtx.indicator = indSel.value;
      const cats = _svcCatsFor(_svcCtx.data, _svcCtx.indicator);
      _svcCtx.category = cats[0] || '';
      const catSel = container.querySelector('#svc-category');
      if (catSel) {
        catSel.innerHTML = cats.map(c =>
          `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`
        ).join('');
        catSel.value = _svcCtx.category;
      }
      renderSvcPane();
    });
  }

  const catSel = container.querySelector('#svc-category');
  if (catSel) {
    catSel.innerHTML = initCats.map(c =>
      `<option value="${escapeHtml(c)}"${c === initCat ? ' selected' : ''}>${escapeHtml(c)}</option>`
    ).join('');
    catSel.addEventListener('change', () => { _svcCtx.category = catSel.value; renderSvcPane(); });
  }

  const unitSel = container.querySelector('#svc-unit');
  if (unitSel) {
    unitSel.addEventListener('change', () => { _svcCtx.unit = unitSel.value; renderSvcPane(); });
  }

  const yearSel = container.querySelector('#svc-year');
  if (yearSel) {
    yearSel.addEventListener('change', () => {
      _svcCtx.year = parseInt(yearSel.value, 10);
      renderSvcPane();
    });
  }

  // Build sex toggle buttons once
  const SVC_SEX = [
    { sex: 'Total',  label: 'TOTAL',  color: '#00dbe9' },
    { sex: 'Male',   label: 'MALE',   color: '#4a9caa' },
    { sex: 'Female', label: 'FEMALE', color: '#ff6b8a' },
  ];
  const sexDiv = container.querySelector('#svc-sex-toggles');
  if (sexDiv) {
    sexDiv.innerHTML = SVC_SEX.map(m =>
      `<button class="hom-toggle svc-sex-btn" data-sex="${m.sex}" style="font-size:9px;letter-spacing:.08em;padding:3px 10px;background:transparent;border:1px solid ${m.color};color:${m.color};border-radius:3px;cursor:pointer;font-family:'Courier New',monospace;opacity:1">${m.label}</button>`
    ).join('');
    sexDiv.querySelectorAll('.svc-sex-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const sex = btn.dataset.sex;
        if (_svcCtx.activeSexes.has(sex)) {
          _svcCtx.activeSexes.delete(sex);
        } else {
          _svcCtx.activeSexes.add(sex);
        }
        renderSvcPane();
      });
    });
  }

  renderSvcPane();
}

function updateSvcSection(iso2, iso3, countryName) {
  if (!_svcCtx) return;
  _svcCtx.iso3        = iso3 || null;
  _svcCtx.countryName = countryName || null;
  _svcCtx.activeSexes = new Set(['Total']);
  renderSvcPane();
}

async function renderSvcPane() {
  if (!_svcCtx) return;
  const { container, data, iso3, countryName, indicator, category, unit, activeSexes, dimension } = _svcCtx;
  const titleEl   = container.querySelector('#violent-title');
  const statusEl  = container.querySelector('#violent-status');
  const yearCtrl  = container.querySelector('#svc-year-ctrl');
  const sexDiv    = container.querySelector('#svc-sex-toggles');
  const chartArea = container.querySelector('#svc-chart-area');
  const tableArea = container.querySelector('#svc-table-area');

  const _svcTitle = countryName
    ? `${countryName.toUpperCase()} — SEXUAL & VIOLENT CRIMES`
    : 'SEXUAL & VIOLENT CRIMES — UNODC';
  if (titleEl) { titleEl.dataset.scramble = _svcTitle; scramble(titleEl, _svcTitle, { duration: 600 }); }
  if (statusEl) { statusEl.textContent = 'LOADING'; statusEl.className = 'module__status pulse-cyan'; }

  const SVC_SEX = [
    { sex: 'Total',  label: 'TOTAL',  color: '#00dbe9' },
    { sex: 'Male',   label: 'MALE',   color: '#4a9caa' },
    { sex: 'Female', label: 'FEMALE', color: '#ff6b8a' },
  ];

  function computeSeriesStats(points) {
    const valid = points.filter(d => d.value != null);
    if (!valid.length) return null;
    const vals   = valid.map(d => d.value);
    const n      = vals.length;
    const avg    = vals.reduce((a, b) => a + b, 0) / n;
    const sv     = [...vals].sort((a, b) => a - b);
    const median = n % 2 === 0 ? (sv[n / 2 - 1] + sv[n / 2]) / 2 : sv[Math.floor(n / 2)];
    const std    = Math.sqrt(vals.reduce((a, b) => a + (b - avg) ** 2, 0) / n);
    const maxPt  = valid.reduce((a, b) => (b.value > a.value ? b : a));
    const minPt  = valid.reduce((a, b) => (b.value < a.value ? b : a));
    const last   = [...valid].sort((a, b) => b.year - a.year)[0];
    return { avg, median, std, max: maxPt, min: minPt, recent: last };
  }

  const isCount = unit === 'Counts';
  const fmtV = v => v != null ? (isCount ? Math.round(v).toLocaleString('en-US') : fmtSmart(v, 2)) : '—';

  if (!iso3) {
    // ── World view ────────────────────────────────────────────
    if (yearCtrl) yearCtrl.style.display = '';
    if (sexDiv)   sexDiv.style.display   = 'none';
    if (chartArea) chartArea.innerHTML   = '';

    const availYears = _svcAvailYears(data, indicator, category, unit);
    const yearSel    = container.querySelector('#svc-year');
    if (yearSel && availYears.length) {
      if (!availYears.includes(_svcCtx.year)) _svcCtx.year = availYears[availYears.length - 1];
      yearSel.innerHTML = [...availYears].reverse()
        .map(y => `<option value="${y}"${y === _svcCtx.year ? ' selected' : ''}>${y}</option>`).join('');
    }
    const selectedYear = _svcCtx.year;

    const unitLbl = isCount ? 'Count' : 'Rate / 100K';

    // Helper: render one sex table + stats block
    function worldSexTable(sexLabel, sexColor, rows) {
      if (!rows.length) return `<p class="text-dim" style="margin-bottom:8px">${sexLabel}: No data for this selection.</p>`;
      const sorted  = [...rows].sort((a, b) => b.value - a.value);
      const vals    = sorted.map(r => r.value);
      const n       = vals.length;
      const avgW    = vals.reduce((a, b) => a + b, 0) / n;
      const sv      = [...vals].sort((a, b) => a - b);
      const medW    = n % 2 === 0 ? (sv[n / 2 - 1] + sv[n / 2]) / 2 : sv[Math.floor(n / 2)];
      const stdW    = Math.sqrt(vals.reduce((a, b) => a + (b - avgW) ** 2, 0) / n);
      return `
        <div style="margin-bottom:16px">
          <div style="font-size:10px;font-family:'Courier New',monospace;color:${sexColor};margin-bottom:6px;letter-spacing:.05em">${sexLabel}</div>
          <div class="drug-table-wrap" style="max-height:300px;overflow-y:auto">
            <table class="drug-table">
              <thead><tr>
                <th style="text-align:right;width:24px">#</th>
                <th>COUNTRY</th>
                <th style="text-align:right">${escapeHtml(unitLbl)}</th>
              </tr></thead>
              <tbody>
                ${sorted.map((r, i) => `<tr>
                  <td class="drug-table__num" style="color:#00dbe9">${i + 1}</td>
                  <td style="font-size:10px">${escapeHtml(r.country)}</td>
                  <td class="drug-table__num">${fmtV(r.value)}</td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>
          <table class="drug-table" style="margin-top:8px">
            <thead><tr><th>STATISTIC</th><th style="text-align:right">${escapeHtml(unitLbl)}</th></tr></thead>
            <tbody>
              <tr><td>Countries (n)</td><td class="drug-table__num">${n}</td></tr>
              <tr><td>Mean</td><td class="drug-table__num">${fmtV(avgW)}</td></tr>
              <tr><td>Median</td><td class="drug-table__num">${fmtV(medW)}</td></tr>
              <tr><td>Std Dev</td><td class="drug-table__num">${fmtV(stdW)}</td></tr>
            </tbody>
          </table>
        </div>`;
    }

    const baseFilter = r =>
      r.indicator === indicator && r.category === category &&
      r.unit === unit && r.year === selectedYear && r.value != null;

    if (dimension === 'by relationship to perpetrator') {
      // No 'Total' rows exist — show Male and Female tables separately
      const maleRows   = data.filter(r => baseFilter(r) && r.sex === 'Male');
      const femaleRows = data.filter(r => baseFilter(r) && r.sex === 'Female');
      if (!maleRows.length && !femaleRows.length) {
        if (tableArea) tableArea.innerHTML = '<p class="text-dim">No data available for this selection.</p>';
        if (statusEl) { statusEl.textContent = 'NO DATA'; statusEl.className = 'module__status'; }
        return;
      }
      if (tableArea) tableArea.innerHTML =
        worldSexTable('MALE',   '#4a9caa', maleRows) +
        worldSexTable('FEMALE', '#ff6b8a', femaleRows) +
        `<p style="font-size:9px;color:#4a4f63;margin-top:6px;font-family:'Courier New',monospace">Source: UNODC Crime Trends Survey (CTS). Year: ${selectedYear}.</p>`;
    } else {
      // Default: filter by Total
      const filtered = data.filter(r => baseFilter(r) && r.sex === 'Total');
      if (!filtered.length) {
        if (tableArea) tableArea.innerHTML = '<p class="text-dim">No data available for this selection.</p>';
        if (statusEl) { statusEl.textContent = 'NO DATA'; statusEl.className = 'module__status'; }
        return;
      }
      if (tableArea) tableArea.innerHTML =
        worldSexTable('TOTAL', '#00dbe9', filtered) +
        `<p style="font-size:9px;color:#00dbe9;margin-top:6px;font-family:'Courier New',monospace">Source: UNODC Crime Trends Survey (CTS). Year: ${selectedYear}.</p>`;
    }

  } else {
    // ── Country view ──────────────────────────────────────────
    if (yearCtrl) yearCtrl.style.display = 'none';
    if (sexDiv) {
      sexDiv.style.display = 'flex';
      sexDiv.querySelectorAll('.svc-sex-btn').forEach(btn => {
        btn.style.opacity = activeSexes.has(btn.dataset.sex) ? '1' : '0.35';
      });
    }

    const countryRows = data.filter(r =>
      r.iso3 === iso3 && r.indicator === indicator && r.category === category && r.unit === unit
    );

    if (!countryRows.length) {
      if (chartArea) chartArea.innerHTML = '';
      if (tableArea) tableArea.innerHTML = '<p class="text-dim">No data available for this country and selection.</p>';
      if (statusEl) { statusEl.textContent = 'NO DATA'; statusEl.className = 'module__status'; }
      return;
    }

    const activeSeries = SVC_SEX
      .filter(m => activeSexes.has(m.sex))
      .map(m => {
        const pts = countryRows.filter(r => r.sex === m.sex && r.value != null)
          .map(r => ({ year: r.year, value: r.value }))
          .sort((a, b) => a.year - b.year);
        return { label: m.label, data: pts, color: m.color };
      })
      .filter(s => s.data.length > 0);

    if (chartArea) {
      if (activeSeries.length) {
        await drawLine(chartArea, activeSeries, { yLabel: isCount ? 'count' : '/ 100K', curve: 'linear' });
      } else {
        chartArea.innerHTML = '<p class="text-dim">Select at least one series to display the chart.</p>';
      }
    }

    const statsRows = SVC_SEX.map(m => {
      const pts = countryRows.filter(r => r.sex === m.sex && r.value != null)
        .map(r => ({ year: r.year, value: r.value }))
        .sort((a, b) => a.year - b.year);
      if (!pts.length) return '';
      const s = computeSeriesStats(pts);
      if (!s) return '';
      return `<tr>
        <td style="color:${m.color};font-size:10px;font-family:'Courier New',monospace;padding:4px 8px">${m.label}</td>
        <td class="drug-table__num">${fmtV(s.recent?.value)}<span style="font-size:9px;color:#6b7a99;margin-left:3px">${s.recent?.year ?? ''}</span></td>
        <td class="drug-table__num">${fmtV(s.max?.value)}<span style="font-size:9px;color:#6b7a99;margin-left:3px">${s.max?.year ? '(' + s.max.year + ')' : ''}</span></td>
        <td class="drug-table__num">${fmtV(s.min?.value)}<span style="font-size:9px;color:#6b7a99;margin-left:3px">${s.min?.year ? '(' + s.min.year + ')' : ''}</span></td>
        <td class="drug-table__num">${fmtV(s.avg)}</td>
        <td class="drug-table__num">${fmtV(s.median)}</td>
        <td class="drug-table__num">${fmtV(s.std)}</td>
      </tr>`;
    }).join('');

    if (tableArea) tableArea.innerHTML = `
      <table class="drug-table">
        <thead>
          <tr style="border-bottom:1px solid #1e2a3a">
            <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">SEX</th>
            <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">LATEST</th>
            <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">MAX (YEAR)</th>
            <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">MIN (YEAR)</th>
            <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">MEAN</th>
            <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">MEDIAN</th>
            <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">STD DEV</th>
          </tr>
        </thead>
        <tbody>${statsRows}</tbody>
      </table>
      <p style="font-size:9px;color:#00dbe9;margin-top:6px;font-family:'Courier New',monospace">Source: UNODC Crime Trends Survey (CTS). Unit: ${escapeHtml(unit)}.</p>`;
  }

  if (statusEl) { statusEl.textContent = 'LOADED'; statusEl.className = 'module__status'; }
}

// ── Corruption & Other Crimes ─────────────────────────────────

let _corrCtx = null;
let _cpiData = null;

/** Render a CPI (0-100) thermometer bar — same visual style as GCI/LSG in Security panel */
function makeCpiScoreBar(v, year) {
  if (v == null || isNaN(v)) {
    return '<p class="text-dim" style="font-size:10px;text-transform:uppercase;margin:0">No data available</p>';
  }
  const pct = Math.min(Math.max(v, 0), 100);
  const clr = pct >= 70 ? '#4caf50' : pct >= 40 ? '#ffc107' : '#f44336';
  const yearStr = year ? ` &nbsp;·&nbsp; ${year}` : '';
  return `<div style="margin-bottom:3px;font-size:12px;color:${clr}">${pct.toFixed(1)}<span style="font-size:9px;color:#6b7a99;margin-left:2px">/ 100${yearStr}</span></div>`
       + `<div style="background:#1a2035;border-radius:2px;height:6px;overflow:hidden">`
       + `<div style="background:${clr};width:${pct}%;height:100%;border-radius:2px;transition:width .6s ease"></div></div>`;
}

async function fetchCpiData() {
  const res = await fetch('/api/data/cpi');
  if (!res.ok) throw new Error(`CPI API ${res.status}`);
  return res.json();
}

const CORR_DIM_INDS = {
  'by type of offence': ['Offences', 'Acts against the environment'],
  'Total':              ['Prevalence rate of bribery (%)'],
};

function _corrPreprocess(rows) {
  const GBR_SUB = new Set(['GBR_E_W', 'GBR_NI', 'GBR_S']);
  const normalized = rows.map(r => {
    if (r.iso3 === 'XKX') return { ...r, country: 'Kosovo' };
    if (r.iso3 === 'PSE') return { ...r, country: 'Palestine' };
    return r;
  });
  const gbrRows  = normalized.filter(r => GBR_SUB.has(r.iso3));
  const restRows = normalized.filter(r => !GBR_SUB.has(r.iso3));
  if (!gbrRows.length) return restRows;

  // Key without unit — used to look up incident counts for rate rows
  const baseKey = r => `${r.indicator}|${r.dimension}|${r.category}|${r.sex}|${r.age}|${r.year}`;
  const gbrKey  = r => `${baseKey(r)}|${r.unit}`;

  // Build count lookup per sub-country: baseKey → { iso3 → count }
  const countLookup = {};
  gbrRows.filter(r => r.unit === 'Counts').forEach(r => {
    const k = baseKey(r);
    if (!countLookup[k]) countLookup[k] = {};
    countLookup[k][r.iso3] = (countLookup[k][r.iso3] || 0) + r.value;
  });

  const gbrMap = {};
  gbrRows.forEach(r => {
    const k = gbrKey(r);
    if (!gbrMap[k]) gbrMap[k] = { ...r, iso3: 'GBR', country: 'United Kingdom', value: 0, _wNum: 0, _wDen: 0, _sum: 0, _n: 0 };
    if (r.unit === 'Counts') {
      gbrMap[k].value += r.value;
    } else {
      // Rate per 100,000: weighted by incident count so combined rate = total_count / total_pop * 100k
      // weight formula: rate = sum(count_i) / sum(count_i / rate_i)
      const rateI  = r.value ?? 0;
      const countI = countLookup[baseKey(r)]?.[r.iso3] ?? 0;
      if (r.unit === 'Rate per 100,000 population' && countI > 0 && rateI > 0) {
        gbrMap[k]._wNum += countI;
        gbrMap[k]._wDen += countI / rateI;
      }
      // Fallback sum for Per cent / other non-Count units
      gbrMap[k]._sum += rateI;
      gbrMap[k]._n   += 1;
    }
  });

  const merged = Object.values(gbrMap).map(r => {
    const out = { ...r };
    if (r.unit !== 'Counts') {
      if (r.unit === 'Rate per 100,000 population' && r._wDen > 0) {
        out.value = r._wNum / r._wDen;
      } else {
        out.value = r._n > 0 ? r._sum / r._n : 0;
      }
    }
    delete out._wNum; delete out._wDen; delete out._sum; delete out._n;
    return out;
  });

  return [...restRows, ...merged];
}

function _corrCatsFor(data, indicator, dimension) {
  return [...new Set(
    data.filter(r => r.indicator === indicator && r.dimension === dimension).map(r => r.category)
  )].filter(Boolean).sort();
}

function _corrUnitsFor(data, indicator, dimension, category) {
  return [...new Set(
    data.filter(r => r.indicator === indicator && r.dimension === dimension && r.category === category && r.value != null).map(r => r.unit)
  )].filter(Boolean).sort();
}

function _corrAvailYears(data, indicator, dimension, category, unit) {
  return [...new Set(
    data.filter(r => r.indicator === indicator && r.dimension === dimension && r.category === category && r.unit === unit && r.value != null).map(r => r.year)
  )].filter(Boolean).sort((a, b) => a - b);
}

function _corrUnitLabel(u) {
  if (u === 'Rate per 100,000 population') return 'Rate / 100K';
  if (u === 'Per cent') return 'Per cent (%)';
  return u;
}

function initCorrSection(container, crimeStats) {
  const raw  = crimeStats?.corruption || [];
  const data = _corrPreprocess(raw);
  const allInds = [...new Set(data.map(r => r.indicator))].filter(Boolean);

  const initDim  = 'by type of offence';
  const dimInds  = (CORR_DIM_INDS[initDim] || []).filter(i => allInds.includes(i));
  const initInd  = dimInds[0] || '';
  const initCats = _corrCatsFor(data, initInd, initDim);
  const initCat  = initCats.includes('Corruption') ? 'Corruption' : (initCats[0] || '');
  const initUnits = _corrUnitsFor(data, initInd, initDim, initCat);
  const initUnit  = initUnits.includes('Rate per 100,000 population') ? 'Rate per 100,000 population' : (initUnits[0] || 'Counts');
  const availYears = _corrAvailYears(data, initInd, initDim, initCat, initUnit);
  const initYear   = availYears.length ? availYears[availYears.length - 1] : 2022;

  _corrCtx = {
    container, data,
    iso3: null, countryName: null,
    dimension: initDim, indicator: initInd, category: initCat, unit: initUnit,
    activeSexes: new Set(['Total']),
    year: initYear,
  };

  function refreshCatUnit() {
    const cats = _corrCatsFor(_corrCtx.data, _corrCtx.indicator, _corrCtx.dimension);
    _corrCtx.category = cats[0] || '';
    const catSel = container.querySelector('#corr-category');
    if (catSel) {
      catSel.innerHTML = cats.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
      catSel.value = _corrCtx.category;
    }
    const units = _corrUnitsFor(_corrCtx.data, _corrCtx.indicator, _corrCtx.dimension, _corrCtx.category);
    _corrCtx.unit = units[0] || '';
    const unitSel = container.querySelector('#corr-unit');
    if (unitSel) {
      unitSel.innerHTML = units.map(u => `<option value="${escapeHtml(u)}">${_corrUnitLabel(u)}</option>`).join('');
      unitSel.value = _corrCtx.unit;
    }
  }

  const dimSel = container.querySelector('#corr-dimension');
  if (dimSel) {
    dimSel.value = initDim;
    dimSel.addEventListener('change', () => {
      _corrCtx.dimension = dimSel.value;
      const inds = (CORR_DIM_INDS[_corrCtx.dimension] || []).filter(i => allInds.includes(i));
      _corrCtx.indicator = inds[0] || '';
      const indSel = container.querySelector('#corr-indicator');
      if (indSel) {
        indSel.innerHTML = inds.map(i => `<option value="${escapeHtml(i)}">${escapeHtml(i)}</option>`).join('');
        indSel.value = _corrCtx.indicator;
      }
      refreshCatUnit();
      renderCorrPane();
    });
  }

  const indSel = container.querySelector('#corr-indicator');
  if (indSel) {
    indSel.innerHTML = dimInds.map(i => `<option value="${escapeHtml(i)}"${i === initInd ? ' selected' : ''}>${escapeHtml(i)}</option>`).join('');
    indSel.addEventListener('change', () => {
      _corrCtx.indicator = indSel.value;
      refreshCatUnit();
      renderCorrPane();
    });
  }

  const catSel = container.querySelector('#corr-category');
  if (catSel) {
    catSel.innerHTML = initCats.map(c => `<option value="${escapeHtml(c)}"${c === initCat ? ' selected' : ''}>${escapeHtml(c)}</option>`).join('');
    catSel.addEventListener('change', () => {
      _corrCtx.category = catSel.value;
      const units = _corrUnitsFor(_corrCtx.data, _corrCtx.indicator, _corrCtx.dimension, _corrCtx.category);
      _corrCtx.unit = units.includes(_corrCtx.unit) ? _corrCtx.unit : (units[0] || '');
      const unitSel = container.querySelector('#corr-unit');
      if (unitSel) {
        unitSel.innerHTML = units.map(u => `<option value="${escapeHtml(u)}"${u === _corrCtx.unit ? ' selected' : ''}>${_corrUnitLabel(u)}</option>`).join('');
        unitSel.value = _corrCtx.unit;
      }
      renderCorrPane();
    });
  }

  const unitSel = container.querySelector('#corr-unit');
  if (unitSel) {
    unitSel.innerHTML = initUnits.map(u => `<option value="${escapeHtml(u)}"${u === initUnit ? ' selected' : ''}>${_corrUnitLabel(u)}</option>`).join('');
    unitSel.addEventListener('change', () => { _corrCtx.unit = unitSel.value; renderCorrPane(); });
  }

  const yearSel = container.querySelector('#corr-year');
  if (yearSel) {
    yearSel.addEventListener('change', () => { _corrCtx.year = parseInt(yearSel.value); renderCorrPane(); });
  }

  const CORR_SEX_DEFS = [
    { sex: 'Total',  label: 'TOTAL',  color: '#00dbe9' },
    { sex: 'Male',   label: 'MALE',   color: '#4a9caa' },
    { sex: 'Female', label: 'FEMALE', color: '#ff6b8a' },
  ];
  const sexDiv = container.querySelector('#corr-sex-toggles');
  if (sexDiv) {
    sexDiv.innerHTML = '';
    CORR_SEX_DEFS.forEach(m => {
      const btn = document.createElement('button');
      btn.className   = 'drug-tab corr-sex-btn';
      btn.dataset.sex = m.sex;
      btn.textContent = m.label;
      btn.style.cssText = `border-color:${m.color};color:${m.color};opacity:${_corrCtx.activeSexes.has(m.sex) ? 1 : 0.45}`;
      btn.addEventListener('click', () => {
        if (_corrCtx.activeSexes.has(m.sex)) {
          if (_corrCtx.activeSexes.size > 1) _corrCtx.activeSexes.delete(m.sex);
        } else {
          _corrCtx.activeSexes.add(m.sex);
        }
        sexDiv.querySelectorAll('.corr-sex-btn').forEach(b => {
          b.style.opacity = _corrCtx.activeSexes.has(b.dataset.sex) ? '1' : '0.45';
        });
        renderCorrPane();
      });
      sexDiv.appendChild(btn);
    });
  }

  renderCorrPane();
}

function updateCorrSection(iso2, iso3, countryName) {
  if (!_corrCtx) return;
  _corrCtx.iso3        = iso3 || null;
  _corrCtx.countryName = countryName || null;
  _corrCtx.activeSexes = new Set(['Total']);
  const sexDiv = _corrCtx.container.querySelector('#corr-sex-toggles');
  if (sexDiv) {
    sexDiv.querySelectorAll('.corr-sex-btn').forEach(b => {
      b.style.opacity = _corrCtx.activeSexes.has(b.dataset.sex) ? '1' : '0.35';
    });
  }
  renderCorrPane();
}

async function renderCorrPane() {
  if (!_corrCtx) return;
  const { container, data, iso3, countryName, indicator, dimension, category, unit, activeSexes } = _corrCtx;

  const titleEl   = container.querySelector('#corr-title');
  const statusEl  = container.querySelector('#corr-status');
  const yearCtrl  = container.querySelector('#corr-year-ctrl');
  const sexDiv    = container.querySelector('#corr-sex-toggles');
  const chartArea = container.querySelector('#corr-chart-area');
  const tableArea = container.querySelector('#corr-table-area');

  const _corrTitle = countryName
    ? `${countryName.toUpperCase()} — CORRUPTION & OTHER CRIMES`
    : 'CORRUPTION & OTHER CRIMES — UNODC';
  if (titleEl) { titleEl.dataset.scramble = _corrTitle; scramble(titleEl, _corrTitle, { duration: 600 }); }
  if (statusEl) { statusEl.textContent = 'LOADING'; statusEl.className = 'module__status pulse-cyan'; }

  // ── CPI thermometer bar ────────────────────────────────────
  const cpiWrap = container.querySelector('#cpi-bar-wrap');
  if (cpiWrap) {
    if (!_cpiData) { try { _cpiData = await fetchCpiData(); } catch (_) {} }
    if (_cpiData) {
      const score = iso3 ? _cpiData.byIso3[iso3.toUpperCase()] : _cpiData.worldAvg;
      const year  = _cpiData.latestYear;
      const worldNote = !iso3 ? ' &nbsp;·&nbsp; WORLD AVERAGE' : '';
      cpiWrap.innerHTML =
        `<p class="uppercase-label text-muted" style="font-size:9px;margin-bottom:var(--space-2)">CORRUPTION PERCEPTIONS INDEX &nbsp;·&nbsp; TRANSPARENCY INTERNATIONAL${worldNote}</p>`
        + makeCpiScoreBar(score != null ? score : null, year);
    }
  }

  const CORR_SEX_DEFS = [
    { sex: 'Total',  label: 'TOTAL',  color: '#00dbe9' },
    { sex: 'Male',   label: 'MALE',   color: '#4a9caa' },
    { sex: 'Female', label: 'FEMALE', color: '#ff6b8a' },
  ];

  const isCount = unit === 'Counts';
  const isPct   = unit === 'Per cent';
  const fmtV = v => v != null
    ? (isCount ? Math.round(v).toLocaleString('en-US') : (isPct ? `${fmtSmart(v, 1)}%` : fmtSmart(v, 2)))
    : '—';
  const unitLbl = _corrUnitLabel(unit);

  function corrSeriesStats(pts) {
    const valid = pts.filter(d => d.value != null);
    if (!valid.length) return null;
    const vals = valid.map(d => d.value);
    const n    = vals.length;
    const avg  = vals.reduce((a, b) => a + b, 0) / n;
    const sv   = [...vals].sort((a, b) => a - b);
    const med  = n % 2 === 0 ? (sv[n / 2 - 1] + sv[n / 2]) / 2 : sv[Math.floor(n / 2)];
    const std  = Math.sqrt(vals.reduce((a, b) => a + (b - avg) ** 2, 0) / n);
    const maxPt = valid.reduce((a, b) => (b.value > a.value ? b : a));
    const minPt = valid.reduce((a, b) => (b.value < a.value ? b : a));
    const last  = [...valid].sort((a, b) => b.year - a.year)[0];
    return { avg, median: med, std, max: maxPt, min: minPt, recent: last };
  }

  if (!iso3) {
    // ── World view ──────────────────────────────────────────────
    if (yearCtrl) yearCtrl.style.display = '';
    if (sexDiv)   sexDiv.style.display   = 'none';
    if (chartArea) chartArea.innerHTML   = '';

    const availYears = _corrAvailYears(data, indicator, dimension, category, unit);
    const yearSel    = container.querySelector('#corr-year');
    if (yearSel && availYears.length) {
      if (!availYears.includes(_corrCtx.year)) _corrCtx.year = availYears[availYears.length - 1];
      yearSel.innerHTML = [...availYears].reverse()
        .map(y => `<option value="${y}"${y === _corrCtx.year ? ' selected' : ''}>${y}</option>`).join('');
    }
    const selectedYear = _corrCtx.year;

    const baseFilter = r =>
      r.indicator === indicator && r.dimension === dimension &&
      r.category === category && r.unit === unit && r.year === selectedYear && r.value != null;

    function worldSexBlock(sexLabel, sexColor, rows) {
      if (!rows.length) return '';
      const sorted = [...rows].sort((a, b) => b.value - a.value);
      const vals   = sorted.map(r => r.value);
      const n      = vals.length;
      const avg    = vals.reduce((a, b) => a + b, 0) / n;
      const sv     = [...vals].sort((a, b) => a - b);
      const med    = n % 2 === 0 ? (sv[n / 2 - 1] + sv[n / 2]) / 2 : sv[Math.floor(n / 2)];
      const std    = Math.sqrt(vals.reduce((a, b) => a + (b - avg) ** 2, 0) / n);
      return `
        <div style="margin-bottom:16px">
          <div style="font-size:10px;font-family:'Courier New',monospace;color:${sexColor};margin-bottom:6px;letter-spacing:.05em">${sexLabel}</div>
          <div class="drug-table-wrap" style="max-height:300px;overflow-y:auto">
            <table class="drug-table">
              <thead><tr>
                <th style="text-align:right;width:24px">#</th>
                <th>COUNTRY</th>
                <th style="text-align:right">${escapeHtml(unitLbl)}</th>
              </tr></thead>
              <tbody>
                ${sorted.map((r, i) => `<tr>
                  <td class="drug-table__num" style="color:#00dbe9">${i + 1}</td>
                  <td style="font-size:10px">${escapeHtml(r.country)}</td>
                  <td class="drug-table__num">${fmtV(r.value)}</td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>
          <table class="drug-table" style="margin-top:8px">
            <thead><tr><th>STATISTIC</th><th style="text-align:right">${escapeHtml(unitLbl)}</th></tr></thead>
            <tbody>
              <tr><td>Countries (n)</td><td class="drug-table__num">${n}</td></tr>
              <tr><td>Mean</td><td class="drug-table__num">${fmtV(avg)}</td></tr>
              <tr><td>Median</td><td class="drug-table__num">${fmtV(med)}</td></tr>
              <tr><td>Std Dev</td><td class="drug-table__num">${fmtV(std)}</td></tr>
            </tbody>
          </table>
        </div>`;
    }

    const totalRows  = data.filter(r => baseFilter(r) && r.sex === 'Total');
    const maleRows   = data.filter(r => baseFilter(r) && r.sex === 'Male');
    const femaleRows = data.filter(r => baseFilter(r) && r.sex === 'Female');

    let html = '';
    if (totalRows.length)  html += worldSexBlock('TOTAL',  '#00dbe9', totalRows);
    if (maleRows.length)   html += worldSexBlock('MALE',   '#4a9caa', maleRows);
    if (femaleRows.length) html += worldSexBlock('FEMALE', '#ff6b8a', femaleRows);

    if (!html) {
      if (tableArea) tableArea.innerHTML = '<p class="text-dim">No data available for this selection.</p>';
      if (statusEl) { statusEl.textContent = 'NO DATA'; statusEl.className = 'module__status'; }
      return;
    }
    html += `<p style="font-size:9px;color:#00dbe9;margin-top:6px;font-family:'Courier New',monospace">Source: UNODC Crime Trends Survey (CTS). Year: ${selectedYear}.</p>`;
    if (tableArea) tableArea.innerHTML = html;

  } else {
    // ── Country view ────────────────────────────────────────────
    if (yearCtrl) yearCtrl.style.display = 'none';
    if (sexDiv) {
      sexDiv.style.display = 'flex';
      sexDiv.querySelectorAll('.corr-sex-btn').forEach(btn => {
        btn.style.opacity = activeSexes.has(btn.dataset.sex) ? '1' : '0.45';
      });
    }

    const countryRows = data.filter(r =>
      r.iso3 === iso3 && r.indicator === indicator && r.dimension === dimension &&
      r.category === category && r.unit === unit
    );

    if (!countryRows.length) {
      if (chartArea) chartArea.innerHTML = '';
      if (tableArea) tableArea.innerHTML = '<p class="text-dim">No data available for this country and selection.</p>';
      if (statusEl) { statusEl.textContent = 'NO DATA'; statusEl.className = 'module__status'; }
      return;
    }

    const activeSeries = CORR_SEX_DEFS
      .filter(m => activeSexes.has(m.sex))
      .map(m => {
        const pts = countryRows
          .filter(r => r.sex === m.sex && r.value != null)
          .map(r => ({ year: r.year, value: r.value }))
          .sort((a, b) => a.year - b.year);
        return { label: m.label, data: pts, color: m.color };
      })
      .filter(s => s.data.length > 0);

    if (chartArea) {
      if (activeSeries.length) {
        await drawLine(chartArea, activeSeries, { yLabel: isCount ? 'count' : (isPct ? '%' : '/ 100K'), curve: 'linear' });
      } else {
        chartArea.innerHTML = '<p class="text-dim">Select at least one series to display the chart.</p>';
      }
    }

    const statsRows = CORR_SEX_DEFS.map(m => {
      const pts = countryRows
        .filter(r => r.sex === m.sex && r.value != null)
        .map(r => ({ year: r.year, value: r.value }))
        .sort((a, b) => a.year - b.year);
      if (!pts.length) return '';
      const s = corrSeriesStats(pts);
      if (!s) return '';
      return `<tr>
        <td style="color:${m.color};font-size:10px;font-family:'Courier New',monospace;padding:4px 8px">${m.label}</td>
        <td class="drug-table__num">${fmtV(s.recent?.value)}<span style="font-size:9px;color:#6b7a99;margin-left:3px">${s.recent?.year ?? ''}</span></td>
        <td class="drug-table__num">${fmtV(s.max?.value)}<span style="font-size:9px;color:#6b7a99;margin-left:3px">${s.max?.year ? '(' + s.max.year + ')' : ''}</span></td>
        <td class="drug-table__num">${fmtV(s.min?.value)}<span style="font-size:9px;color:#6b7a99;margin-left:3px">${s.min?.year ? '(' + s.min.year + ')' : ''}</span></td>
        <td class="drug-table__num">${fmtV(s.avg)}</td>
        <td class="drug-table__num">${fmtV(s.median)}</td>
        <td class="drug-table__num">${fmtV(s.std)}</td>
      </tr>`;
    }).join('');

    if (tableArea) tableArea.innerHTML = `
      <table class="drug-table">
        <thead>
          <tr style="border-bottom:1px solid #1e2a3a">
            <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">SEX</th>
            <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">LATEST</th>
            <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">MAX (YEAR)</th>
            <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">MIN (YEAR)</th>
            <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">MEAN</th>
            <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">MEDIAN</th>
            <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">STD DEV</th>
          </tr>
        </thead>
        <tbody>${statsRows}</tbody>
      </table>
      <p style="font-size:9px;color:#00dbe9;margin-top:6px;font-family:'Courier New',monospace">Source: UNODC Crime Trends Survey (CTS). Unit: ${escapeHtml(unit)}.</p>`;
  }

  if (statusEl) { statusEl.textContent = 'LOADED'; statusEl.className = 'module__status'; }
}

// ── Access to Justice ─────────────────────────────────────────

let _justCtx = null;

function _justPreprocess(rows) {
  const GBR_SUB = new Set(['GBR_E_W', 'GBR_NI', 'GBR_S']);
  const normalized = rows.map(r => {
    if (r.iso3 === 'XKX') return { ...r, country: 'Kosovo' };
    if (r.iso3 === 'PSE') return { ...r, country: 'Palestine' };
    return r;
  });
  const gbrRows  = normalized.filter(r => GBR_SUB.has(r.iso3));
  const restRows = normalized.filter(r => !GBR_SUB.has(r.iso3));
  if (!gbrRows.length) return restRows;

  // Age is a meaningful dimension here — include it in the merge key
  const baseKey = r => `${r.indicator}|${r.dimension}|${r.category}|${r.sex}|${r.age}|${r.year}`;
  const fullKey = r => `${baseKey(r)}|${r.unit}`;

  // Build count lookup per sub-country for weighted-average rate calculation
  const countLookup = {};
  gbrRows.filter(r => r.unit === 'Counts').forEach(r => {
    const k = baseKey(r);
    if (!countLookup[k]) countLookup[k] = {};
    countLookup[k][r.iso3] = (countLookup[k][r.iso3] || 0) + r.value;
  });

  const gbrMap = {};
  gbrRows.forEach(r => {
    const k = fullKey(r);
    if (!gbrMap[k]) gbrMap[k] = { ...r, iso3: 'GBR', country: 'United Kingdom', value: 0, _wNum: 0, _wDen: 0, _sum: 0, _n: 0 };
    if (r.unit === 'Counts') {
      gbrMap[k].value += r.value;
    } else {
      const rateI  = r.value ?? 0;
      const countI = countLookup[baseKey(r)]?.[r.iso3] ?? 0;
      if (r.unit === 'Rate per 100,000 population' && countI > 0 && rateI > 0) {
        gbrMap[k]._wNum += countI;
        gbrMap[k]._wDen += countI / rateI;
      }
      gbrMap[k]._sum += rateI;
      gbrMap[k]._n   += 1;
    }
  });

  const merged = Object.values(gbrMap).map(r => {
    const out = { ...r };
    if (r.unit !== 'Counts') {
      if (r.unit === 'Rate per 100,000 population' && r._wDen > 0) {
        out.value = r._wNum / r._wDen;
      } else {
        out.value = r._n > 0 ? r._sum / r._n : 0;
      }
    }
    delete out._wNum; delete out._wDen; delete out._sum; delete out._n;
    return out;
  });

  return [...restRows, ...merged];
}

function _justDimsFor(data, indicator) {
  return [...new Set(data.filter(r => r.indicator === indicator).map(r => r.dimension))].filter(Boolean).sort();
}

function _justCatsFor(data, indicator, dimension) {
  return [...new Set(
    data.filter(r => r.indicator === indicator && r.dimension === dimension).map(r => r.category)
  )].filter(Boolean).sort();
}

function _justUnitsFor(data, indicator, dimension, category, age) {
  return [...new Set(
    data.filter(r =>
      r.indicator === indicator && r.dimension === dimension &&
      r.category === category && r.age === age && r.value != null
    ).map(r => r.unit)
  )].filter(Boolean).sort();
}

function _justAvailYears(data, indicator, dimension, category, age, unit) {
  return [...new Set(
    data.filter(r =>
      r.indicator === indicator && r.dimension === dimension &&
      r.category === category && r.age === age && r.unit === unit && r.value != null
    ).map(r => r.year)
  )].filter(Boolean).sort((a, b) => a - b);
}

function _justUnitLabel(u) {
  if (u === 'Rate per 100,000 population') return 'Rate / 100K';
  return u;
}

function initJustSection(container, crimeStats) {
  const raw  = crimeStats?.justice || [];
  const data = _justPreprocess(raw);

  const allInds  = [...new Set(data.map(r => r.indicator))].filter(Boolean).sort();
  const initInd  = allInds.includes('Persons convicted') ? 'Persons convicted' : (allInds[0] || '');
  const initDims = _justDimsFor(data, initInd);
  const initDim  = initDims.includes('Total') ? 'Total' : (initDims[0] || '');
  const initCats = _justCatsFor(data, initInd, initDim);
  const initCat  = initCats.includes('Total') ? 'Total' : (initCats[0] || '');
  const initAge  = 'Total';
  const initUnits = _justUnitsFor(data, initInd, initDim, initCat, initAge);
  const initUnit  = initUnits.includes('Counts') ? 'Counts' : (initUnits[0] || 'Counts');
  const availYears = _justAvailYears(data, initInd, initDim, initCat, initAge, initUnit);
  const initYear   = availYears.length ? availYears[availYears.length - 1] : 2022;

  _justCtx = {
    container, data,
    iso3: null, countryName: null,
    indicator: initInd, dimension: initDim, category: initCat,
    age: initAge, unit: initUnit,
    activeSexes: new Set(['Total']),
    year: initYear,
  };

  function refreshDims() {
    const dims = _justDimsFor(_justCtx.data, _justCtx.indicator);
    _justCtx.dimension = dims.includes('Total') ? 'Total' : (dims[0] || '');
    const dimSel = container.querySelector('#just-dimension');
    if (dimSel) {
      dimSel.innerHTML = dims.map(d =>
        `<option value="${escapeHtml(d)}"${d === _justCtx.dimension ? ' selected' : ''}>${escapeHtml(d)}</option>`
      ).join('');
    }
    refreshCats();
  }

  function refreshCats() {
    const cats = _justCatsFor(_justCtx.data, _justCtx.indicator, _justCtx.dimension);
    _justCtx.category = cats.includes('Total') ? 'Total' : (cats[0] || '');
    const catSel = container.querySelector('#just-category');
    if (catSel) {
      catSel.innerHTML = cats.map(c =>
        `<option value="${escapeHtml(c)}"${c === _justCtx.category ? ' selected' : ''}>${escapeHtml(c)}</option>`
      ).join('');
    }
    refreshUnits();
  }

  function refreshUnits() {
    const units = _justUnitsFor(_justCtx.data, _justCtx.indicator, _justCtx.dimension, _justCtx.category, _justCtx.age);
    _justCtx.unit = units.includes(_justCtx.unit) ? _justCtx.unit : (units.includes('Counts') ? 'Counts' : (units[0] || 'Counts'));
    const unitSel = container.querySelector('#just-unit');
    if (unitSel) {
      unitSel.innerHTML = units.map(u =>
        `<option value="${escapeHtml(u)}"${u === _justCtx.unit ? ' selected' : ''}>${_justUnitLabel(u)}</option>`
      ).join('');
    }
  }

  const indSel = container.querySelector('#just-indicator');
  if (indSel) {
    indSel.innerHTML = allInds.map(i =>
      `<option value="${escapeHtml(i)}"${i === initInd ? ' selected' : ''}>${escapeHtml(i)}</option>`
    ).join('');
    indSel.addEventListener('change', () => {
      _justCtx.indicator = indSel.value;
      refreshDims();
      renderJustPane();
    });
  }

  const dimSel = container.querySelector('#just-dimension');
  if (dimSel) {
    dimSel.innerHTML = initDims.map(d =>
      `<option value="${escapeHtml(d)}"${d === initDim ? ' selected' : ''}>${escapeHtml(d)}</option>`
    ).join('');
    dimSel.addEventListener('change', () => {
      _justCtx.dimension = dimSel.value;
      refreshCats();
      renderJustPane();
    });
  }

  const catSel = container.querySelector('#just-category');
  if (catSel) {
    catSel.innerHTML = initCats.map(c =>
      `<option value="${escapeHtml(c)}"${c === initCat ? ' selected' : ''}>${escapeHtml(c)}</option>`
    ).join('');
    catSel.addEventListener('change', () => {
      _justCtx.category = catSel.value;
      refreshUnits();
      renderJustPane();
    });
  }

  const ageSel = container.querySelector('#just-age');
  if (ageSel) {
    ageSel.addEventListener('change', () => {
      _justCtx.age = ageSel.value;
      refreshUnits();
      renderJustPane();
    });
  }

  const unitSel = container.querySelector('#just-unit');
  if (unitSel) {
    unitSel.innerHTML = initUnits.map(u =>
      `<option value="${escapeHtml(u)}"${u === initUnit ? ' selected' : ''}>${_justUnitLabel(u)}</option>`
    ).join('');
    unitSel.addEventListener('change', () => { _justCtx.unit = unitSel.value; renderJustPane(); });
  }

  const yearSel = container.querySelector('#just-year');
  if (yearSel) {
    yearSel.addEventListener('change', () => { _justCtx.year = parseInt(yearSel.value); renderJustPane(); });
  }

  const JUST_SEX_DEFS = [
    { sex: 'Total',  label: 'TOTAL',  color: '#00dbe9' },
    { sex: 'Male',   label: 'MALE',   color: '#4a9caa' },
    { sex: 'Female', label: 'FEMALE', color: '#ff6b8a' },
  ];
  const sexDiv = container.querySelector('#just-sex-toggles');
  if (sexDiv) {
    sexDiv.innerHTML = '';
    JUST_SEX_DEFS.forEach(m => {
      const btn = document.createElement('button');
      btn.className   = 'drug-tab just-sex-btn';
      btn.dataset.sex = m.sex;
      btn.textContent = m.label;
      btn.style.cssText = `border-color:${m.color};color:${m.color};opacity:${_justCtx.activeSexes.has(m.sex) ? 1 : 0.55}`;
      btn.addEventListener('click', () => {
        if (_justCtx.activeSexes.has(m.sex)) {
          if (_justCtx.activeSexes.size > 1) _justCtx.activeSexes.delete(m.sex);
        } else {
          _justCtx.activeSexes.add(m.sex);
        }
        sexDiv.querySelectorAll('.just-sex-btn').forEach(b => {
          b.style.opacity = _justCtx.activeSexes.has(b.dataset.sex) ? '1' : '0.55';
        });
        renderJustPane();
      });
      sexDiv.appendChild(btn);
    });
  }

  renderJustPane();
}

function updateJustSection(iso2, iso3, countryName) {
  if (!_justCtx) return;
  _justCtx.iso3        = iso3 || null;
  _justCtx.countryName = countryName || null;
  _justCtx.activeSexes = new Set(['Total']);
  const sexDiv = _justCtx.container.querySelector('#just-sex-toggles');
  if (sexDiv) {
    sexDiv.querySelectorAll('.just-sex-btn').forEach(b => {
      b.style.opacity = _justCtx.activeSexes.has(b.dataset.sex) ? '1' : '0.35';
    });
  }
  renderJustPane();
}

async function renderJustPane() {
  if (!_justCtx) return;
  const { container, data, iso3, countryName, indicator, dimension, category, age, unit, activeSexes } = _justCtx;
  const titleEl   = container.querySelector('#just-title');
  const statusEl  = container.querySelector('#just-status');
  const yearCtrl  = container.querySelector('#just-year-ctrl');
  const sexDiv    = container.querySelector('#just-sex-toggles');
  const chartArea = container.querySelector('#just-chart-area');
  const tableArea = container.querySelector('#just-table-area');

  const _justTitle = countryName
    ? `${countryName.toUpperCase()} — ACCESS TO JUSTICE`
    : 'ACCESS TO JUSTICE — UNODC';
  if (titleEl) { titleEl.dataset.scramble = _justTitle; scramble(titleEl, _justTitle, { duration: 600 }); }
  if (statusEl) { statusEl.textContent = 'LOADING'; statusEl.className = 'module__status pulse-cyan'; }

  const JUST_SEX_DEFS = [
    { sex: 'Total',  label: 'TOTAL',  color: '#00dbe9' },
    { sex: 'Male',   label: 'MALE',   color: '#4a9caa' },
    { sex: 'Female', label: 'FEMALE', color: '#ff6b8a' },
  ];
  const isCount = unit === 'Counts';
  const fmtV    = v => v != null ? (isCount ? Math.round(v).toLocaleString('en-US') : fmtSmart(v, 2)) : '—';
  const unitLbl = _justUnitLabel(unit);

  function justStats(pts) {
    const valid = pts.filter(d => d.value != null);
    if (!valid.length) return null;
    const vals = valid.map(d => d.value);
    const n    = vals.length;
    const avg  = vals.reduce((a, b) => a + b, 0) / n;
    const sv   = [...vals].sort((a, b) => a - b);
    const med  = n % 2 === 0 ? (sv[n / 2 - 1] + sv[n / 2]) / 2 : sv[Math.floor(n / 2)];
    const std  = Math.sqrt(vals.reduce((a, b) => a + (b - avg) ** 2, 0) / n);
    const maxPt = valid.reduce((a, b) => (b.value > a.value ? b : a));
    const minPt = valid.reduce((a, b) => (b.value < a.value ? b : a));
    const last  = [...valid].sort((a, b) => b.year - a.year)[0];
    return { avg, median: med, std, max: maxPt, min: minPt, recent: last };
  }

  if (!iso3) {
    // ── World view ──
    if (yearCtrl) yearCtrl.style.display = '';
    if (sexDiv)   sexDiv.style.display   = 'none';
    if (chartArea) chartArea.innerHTML   = '';

    const availYears = _justAvailYears(data, indicator, dimension, category, age, unit);
    const yearSel    = container.querySelector('#just-year');
    if (yearSel && availYears.length) {
      if (!availYears.includes(_justCtx.year)) _justCtx.year = availYears[availYears.length - 1];
      yearSel.innerHTML = [...availYears].reverse()
        .map(y => `<option value="${y}"${y === _justCtx.year ? ' selected' : ''}>${y}</option>`).join('');
    }
    const selectedYear = _justCtx.year;

    const filtered = data.filter(r =>
      r.indicator === indicator && r.dimension === dimension &&
      r.category === category && r.age === age && r.unit === unit &&
      r.year === selectedYear && r.sex === 'Total' && r.value != null
    );

    if (!filtered.length) {
      if (tableArea) tableArea.innerHTML = '<p class="text-dim">No data available for this selection.</p>';
      if (statusEl) { statusEl.textContent = 'NO DATA'; statusEl.className = 'module__status'; }
      return;
    }

    const sorted = [...filtered].sort((a, b) => b.value - a.value);
    const vals   = sorted.map(r => r.value);
    const n      = vals.length;
    const avg    = vals.reduce((a, b) => a + b, 0) / n;
    const sv     = [...vals].sort((a, b) => a - b);
    const med    = n % 2 === 0 ? (sv[n / 2 - 1] + sv[n / 2]) / 2 : sv[Math.floor(n / 2)];
    const std    = Math.sqrt(vals.reduce((a, b) => a + (b - avg) ** 2, 0) / n);
    const maxR   = sorted[0];
    const minR   = sorted[sorted.length - 1];

    if (tableArea) tableArea.innerHTML = `
      <div class="drug-table-wrap" style="max-height:300px;overflow-y:auto">
        <table class="drug-table">
          <thead><tr>
            <th style="text-align:right;width:24px">#</th>
            <th>COUNTRY</th>
            <th style="text-align:right">${escapeHtml(unitLbl)}</th>
          </tr></thead>
          <tbody>
            ${sorted.map((r, i) => `<tr>
              <td class="drug-table__num" style="color:#00dbe9">${i + 1}</td>
              <td style="font-size:10px">${escapeHtml(r.country)}</td>
              <td class="drug-table__num">${fmtV(r.value)}</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
      <table class="drug-table" style="margin-top:8px">
        <thead><tr><th>STATISTIC</th><th style="text-align:right">${escapeHtml(unitLbl)}</th></tr></thead>
        <tbody>
          <tr><td>Countries (n)</td><td class="drug-table__num">${n}</td></tr>
          <tr><td>Max</td><td class="drug-table__num">${fmtV(maxR?.value)}<span style="font-size:9px;color:#6b7a99;margin-left:4px">(${escapeHtml(maxR?.country || '')})</span></td></tr>
          <tr><td>Min</td><td class="drug-table__num">${fmtV(minR?.value)}<span style="font-size:9px;color:#6b7a99;margin-left:4px">(${escapeHtml(minR?.country || '')})</span></td></tr>
          <tr><td>Mean</td><td class="drug-table__num">${fmtV(avg)}</td></tr>
          <tr><td>Median</td><td class="drug-table__num">${fmtV(med)}</td></tr>
          <tr><td>Std Dev</td><td class="drug-table__num">${fmtV(std)}</td></tr>
        </tbody>
      </table>
      <p style="font-size:9px;color:#00dbe9;margin-top:6px;font-family:'Courier New',monospace">Source: UNODC Crime Trends Survey (CTS). Year: ${selectedYear}. Age: ${escapeHtml(age)}.</p>`;

  } else {
    // ── Country view ──
    if (yearCtrl) yearCtrl.style.display = 'none';
    if (sexDiv) {
      sexDiv.style.display = 'flex';
      sexDiv.querySelectorAll('.just-sex-btn').forEach(btn => {
        btn.style.opacity = activeSexes.has(btn.dataset.sex) ? '1' : '0.35';
      });
    }

    const countryRows = data.filter(r =>
      r.iso3 === iso3 && r.indicator === indicator && r.dimension === dimension &&
      r.category === category && r.age === age && r.unit === unit
    );

    if (!countryRows.length) {
      if (chartArea) chartArea.innerHTML = '';
      if (tableArea) tableArea.innerHTML = '<p class="text-dim">No data available for this country and selection.</p>';
      if (statusEl) { statusEl.textContent = 'NO DATA'; statusEl.className = 'module__status'; }
      return;
    }

    const activeSeries = JUST_SEX_DEFS
      .filter(m => activeSexes.has(m.sex))
      .map(m => {
        const pts = countryRows
          .filter(r => r.sex === m.sex && r.value != null)
          .map(r => ({ year: r.year, value: r.value }))
          .sort((a, b) => a.year - b.year);
        return { label: m.label, data: pts, color: m.color };
      })
      .filter(s => s.data.length > 0);

    if (chartArea) {
      chartArea.innerHTML = '';
      if (activeSeries.length) {
        await drawLine(chartArea, activeSeries, { yLabel: isCount ? 'count' : '/ 100K', curve: 'linear' });
      } else {
        chartArea.innerHTML = '<p class="text-dim">Select at least one series to display the chart.</p>';
      }
    }

    const statsRows = JUST_SEX_DEFS.map(m => {
      const pts = countryRows
        .filter(r => r.sex === m.sex && r.value != null)
        .map(r => ({ year: r.year, value: r.value }))
        .sort((a, b) => a.year - b.year);
      if (!pts.length) return '';
      const s = justStats(pts);
      if (!s) return '';
      return `<tr>
        <td style="color:${m.color};font-size:10px;font-family:'Courier New',monospace;padding:4px 8px">${m.label}</td>
        <td class="drug-table__num">${fmtV(s.recent?.value)}<span style="font-size:9px;color:#6b7a99;margin-left:3px">${s.recent?.year ?? ''}</span></td>
        <td class="drug-table__num">${fmtV(s.max?.value)}<span style="font-size:9px;color:#6b7a99;margin-left:3px">${s.max?.year ? '(' + s.max.year + ')' : ''}</span></td>
        <td class="drug-table__num">${fmtV(s.min?.value)}<span style="font-size:9px;color:#6b7a99;margin-left:3px">${s.min?.year ? '(' + s.min.year + ')' : ''}</span></td>
        <td class="drug-table__num">${fmtV(s.avg)}</td>
        <td class="drug-table__num">${fmtV(s.median)}</td>
        <td class="drug-table__num">${fmtV(s.std)}</td>
      </tr>`;
    }).join('');

    if (tableArea) tableArea.innerHTML = `
      <table class="drug-table">
        <thead>
          <tr style="border-bottom:1px solid #1e2a3a">
            <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">SEX</th>
            <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">LATEST</th>
            <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">MAX (YEAR)</th>
            <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">MIN (YEAR)</th>
            <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">MEAN</th>
            <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">MEDIAN</th>
            <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">STD DEV</th>
          </tr>
        </thead>
        <tbody>${statsRows}</tbody>
      </table>
      <p style="font-size:9px;color:#00dbe9;margin-top:6px;font-family:'Courier New',monospace">Source: UNODC Crime Trends Survey (CTS). Unit: ${escapeHtml(unit)}. Age: ${escapeHtml(age)}.</p>`;
  }

  if (statusEl) { statusEl.textContent = 'LOADED'; statusEl.className = 'module__status'; }
}

// ── Trafficking — UNODC ───────────────────────────────────────

let _trafCtx = null;

const TRAF_FA_SEXES = [
  { sex: 'Total',   label: 'TOTAL',   color: '#00dbe9' },
  { sex: 'Male',    label: 'MALE',    color: '#4a9caa' },
  { sex: 'Female',  label: 'FEMALE',  color: '#ff6b8a' },
  { sex: 'na',      label: 'N/A',     color: '#8888aa' },
  { sex: 'Unknown', label: 'UNKNOWN', color: '#6b7a99' },
];

const TRAF_HU_SEXES = [
  { sex: 'Total',   label: 'TOTAL',   color: '#00dbe9' },
  { sex: 'Male',    label: 'MALE',    color: '#4a9caa' },
  { sex: 'Female',  label: 'FEMALE',  color: '#ff6b8a' },
  { sex: 'Other',   label: 'OTHER',   color: '#f0a500' },
  { sex: 'Unknown', label: 'UNKNOWN', color: '#6b7a99' },
];

// -- Shared helpers --

function _trafUniq(data, field, filters = {}) {
  return [...new Set(
    data.filter(r => Object.entries(filters).every(([k, v]) => !v || r[k] === v))
        .map(r => r[field])
  )].filter(Boolean).sort();
}

function _trafFmtV(v) {
  if (v == null) return '—';
  if (v >= 1000) return v.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (parseFloat(v.toFixed(1)) === 0 && v !== 0) return parseFloat(v.toPrecision(3)).toString();
  return v.toLocaleString('en-US', { maximumFractionDigits: 1 });
}

// HT effective value: <5 → 1 (min) or 5 (max)
function _trafHuVal(r, showMax) {
  if (r.is_lt5) return showMax ? 5 : 1;
  return r.value;
}

// Rebuild a <select> in-place and return the chosen value
function _trafRebuildSel(sel, values, current) {
  if (!sel) return current;
  sel.innerHTML = values.map(v => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join('');
  const chosen = values.includes(current) ? current : (values[0] || '');
  sel.value = chosen;
  return chosen;
}

// ── FIREARMS init & render ────────────────────────────────────

function _trafFaInitControls(container, data) {
  const $ = id => container.querySelector(`#${id}`);

  const allInds = _trafUniq(data, 'indicator');
  const initInd = allInds[0] || '';
  const allDims = _trafUniq(data, 'dimension', { indicator: initInd });
  const initDim = allDims.includes('Total') ? 'Total' : (allDims[0] || '');
  const allCats = _trafUniq(data, 'category', { indicator: initInd, dimension: initDim });
  const initCat = allCats.includes('Total') ? 'Total' : (allCats[0] || '');
  const allAges = _trafUniq(data, 'age', { indicator: initInd });
  const initAge = allAges.includes('Total') ? 'Total' : (allAges[0] || '');
  const allSexes = _trafUniq(data, 'sex', { indicator: initInd });
  const initSex = allSexes.includes('Total') ? 'Total' : (allSexes[0] || '');
  const availYears = [...new Set(data.map(r => r.year))].filter(Boolean).sort((a,b)=>a-b);
  const initYear = availYears[availYears.length - 1] || null;

  _trafCtx.fa = {
    indicator: initInd, dimension: initDim, category: initCat,
    age: initAge, sex: initSex, year: initYear,
    activeSexes: new Set(['Total']),
  };

  // Indicator
  const indSel = $('traf-fa-indicator');
  if (indSel) {
    indSel.innerHTML = allInds.map(i => `<option value="${escapeHtml(i)}">${escapeHtml(i)}</option>`).join('');
    indSel.value = initInd;
    indSel.addEventListener('change', () => {
      _trafCtx.fa.indicator = indSel.value;
      const dims = _trafUniq(data, 'dimension', { indicator: _trafCtx.fa.indicator });
      _trafCtx.fa.dimension = _trafRebuildSel($('traf-fa-dimension'), dims, _trafCtx.fa.dimension);
      const cats = _trafUniq(data, 'category', { indicator: _trafCtx.fa.indicator, dimension: _trafCtx.fa.dimension });
      _trafCtx.fa.category = _trafRebuildSel($('traf-fa-category'), cats, _trafCtx.fa.category);
      const ages = _trafUniq(data, 'age', { indicator: _trafCtx.fa.indicator });
      _trafCtx.fa.age = _trafRebuildSel($('traf-fa-age'), ages, _trafCtx.fa.age);
      renderTrafFaPane();
    });
  }

  // Dimension
  const dimSel = $('traf-fa-dimension');
  if (dimSel) {
    dimSel.innerHTML = allDims.map(d => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
    dimSel.value = initDim;
    dimSel.addEventListener('change', () => {
      _trafCtx.fa.dimension = dimSel.value;
      const cats = _trafUniq(data, 'category', { indicator: _trafCtx.fa.indicator, dimension: _trafCtx.fa.dimension });
      _trafCtx.fa.category = _trafRebuildSel($('traf-fa-category'), cats, _trafCtx.fa.category);
      renderTrafFaPane();
    });
  }

  // Category
  const catSel = $('traf-fa-category');
  if (catSel) {
    catSel.innerHTML = allCats.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    catSel.value = initCat;
    catSel.addEventListener('change', () => { _trafCtx.fa.category = catSel.value; renderTrafFaPane(); });
  }

  // Age
  const ageSel = $('traf-fa-age');
  if (ageSel) {
    ageSel.innerHTML = allAges.map(a => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`).join('');
    ageSel.value = initAge;
    ageSel.addEventListener('change', () => { _trafCtx.fa.age = ageSel.value; renderTrafFaPane(); });
  }

  // Sex (world: dropdown; country: toggles built below)
  const sexSel = $('traf-fa-sex');
  if (sexSel) {
    sexSel.innerHTML = allSexes.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
    sexSel.value = initSex;
    sexSel.addEventListener('change', () => { _trafCtx.fa.sex = sexSel.value; renderTrafFaPane(); });
  }

  // Year
  const yearSel = $('traf-fa-year');
  if (yearSel) {
    yearSel.innerHTML = availYears.map(y => `<option value="${y}">${y}</option>`).join('');
    if (initYear) yearSel.value = initYear;
    yearSel.addEventListener('change', () => { _trafCtx.fa.year = parseInt(yearSel.value); renderTrafFaPane(); });
  }

  // Sex toggles (country view)
  const togDiv = $('traf-fa-sex-toggles');
  if (togDiv) {
    togDiv.innerHTML = TRAF_FA_SEXES.map(m =>
      `<button class="drug-tab traf-fa-sex-btn" data-sex="${m.sex}" style="opacity:${m.sex==='Total'?'1':'0.45'};color:#dbfcff;border-color:#00dbe9">${m.label}</button>`
    ).join('');
    togDiv.querySelectorAll('.traf-fa-sex-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const sex = btn.dataset.sex;
        if (_trafCtx.fa.activeSexes.has(sex)) {
          if (_trafCtx.fa.activeSexes.size > 1) _trafCtx.fa.activeSexes.delete(sex);
        } else {
          _trafCtx.fa.activeSexes.add(sex);
        }
        togDiv.querySelectorAll('.traf-fa-sex-btn').forEach(b => {
          b.style.opacity = _trafCtx.fa.activeSexes.has(b.dataset.sex) ? '1' : '0.45';
        });
        renderTrafFaPane();
      });
    });
  }
}

async function renderTrafFaPane() {
  if (!_trafCtx) return;
  const { container, faData, iso3, countryName } = _trafCtx;
  const { indicator, dimension, category, age, sex, year, activeSexes } = _trafCtx.fa;
  const $ = id => container.querySelector(`#${id}`);
  const titleEl   = $('traf-title');
  const statusEl  = $('traf-status');
  const chartArea = $('traf-fa-chart-area');
  const tableArea = $('traf-fa-table-area');
  const yearCtrl  = $('traf-fa-year-ctrl');
  const sexCtrl   = $('traf-fa-sex-ctrl');
  const togDiv    = $('traf-fa-sex-toggles');
  if (chartArea) chartArea.innerHTML = '';
  if (tableArea) tableArea.innerHTML = '';
  if (titleEl) { titleEl.dataset.scramble = 'FIREARMS TRAFFICKING — UNODC'; scramble(titleEl, 'FIREARMS TRAFFICKING — UNODC', { duration: 600 }); }
  if (statusEl) { statusEl.textContent = 'LOADING…'; statusEl.className = 'module__status loading'; }

  if (!iso3) {
    // World view: year dropdown + sex dropdown, table only (no chart)
    if (chartArea) chartArea.style.display = 'none';
    if (yearCtrl) yearCtrl.style.display = '';
    if (sexCtrl)  sexCtrl.style.display  = '';
    if (togDiv)   togDiv.style.display   = 'none';

    const yearSel = $('traf-fa-year');
    const availYrs = [...new Set(
      faData.filter(r => r.indicator === indicator && r.dimension === dimension &&
                         r.category === category && r.age === age && r.sex === sex)
            .map(r => r.year)
    )].filter(Boolean).sort((a,b)=>a-b);
    if (yearSel) {
      yearSel.innerHTML = availYrs.map(y => `<option value="${y}">${y}</option>`).join('');
      if (!availYrs.includes(_trafCtx.fa.year)) _trafCtx.fa.year = availYrs[availYrs.length-1] || null;
      if (_trafCtx.fa.year) yearSel.value = _trafCtx.fa.year;
    }
    const selYear = _trafCtx.fa.year;

    const filtered = faData.filter(r =>
      r.indicator === indicator && r.dimension === dimension && r.category === category &&
      r.age === age && r.sex === sex && r.year === selYear && r.value != null
    ).sort((a,b) => b.value - a.value).slice(0, 25);

    if (!filtered.length) {
      if (tableArea) tableArea.innerHTML = '<p class="text-dim">No data for this selection.</p>';
      if (statusEl) { statusEl.textContent = 'NO DATA'; statusEl.className = 'module__status'; }
      return;
    }

    if (tableArea) {
      const rows = filtered.map(r =>
        `<tr><td style="font-size:10px;padding:3px 8px">${escapeHtml(r.country)}</td>
              <td class="drug-table__num">${_trafFmtV(r.value)}</td></tr>`
      ).join('');
      tableArea.innerHTML = `<table class="drug-table">
        <thead><tr>
          <th style="text-align:left;font-size:9px;letter-spacing:.08em;color:#6b7a99;padding:4px 8px">COUNTRY</th>
          <th style="font-size:9px;letter-spacing:.08em;color:#6b7a99">COUNTS</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p style="font-size:9px;color:#4a4f63;margin-top:6px;font-family:'Courier New',monospace">Source: UNODC Firearms Trafficking. Year: ${selYear}. Top 25 shown.</p>`;
    }
  } else {
    // Country view: sex toggles, time series chart
    if (chartArea) chartArea.style.display = '';
    if (yearCtrl) yearCtrl.style.display = 'none';
    if (sexCtrl)  sexCtrl.style.display  = 'none';
    if (togDiv)   togDiv.style.display   = 'flex';

    const countryRows = faData.filter(r =>
      r.iso3 === iso3 && r.indicator === indicator && r.dimension === dimension &&
      r.category === category && r.age === age
    );

    if (!countryRows.length) {
      if (tableArea) tableArea.innerHTML = '<p class="text-dim">No firearms trafficking data for this country.</p>';
      if (statusEl) { statusEl.textContent = 'NO DATA'; statusEl.className = 'module__status'; }
      return;
    }

    const activeSeries = TRAF_FA_SEXES
      .filter(m => activeSexes.has(m.sex))
      .map(m => ({
        label: m.label, color: m.color,
        data: countryRows.filter(r => r.sex === m.sex && r.value != null)
                         .map(r => ({ year: r.year, value: r.value }))
                         .sort((a,b) => a.year - b.year),
      }))
      .filter(s => s.data.length > 0);

    if (chartArea) {
      if (activeSeries.length) await drawLine(chartArea, activeSeries, { yLabel: 'count', curve: 'linear' });
      else chartArea.innerHTML = '<p class="text-dim">Select at least one series.</p>';
    }

    if (tableArea) {
      const rows = TRAF_FA_SEXES.map(m => {
        const pts = countryRows.filter(r => r.sex === m.sex && r.value != null)
                               .map(r => ({ year: r.year, value: r.value })).sort((a,b)=>a.year-b.year);
        if (!pts.length) return '';
        const latest = pts[pts.length-1];
        const maxPt  = pts.reduce((a,b) => a.value >= b.value ? a : b);
        const minPt  = pts.reduce((a,b) => a.value <= b.value ? a : b);
        const avg    = pts.reduce((s,p)=>s+p.value,0)/pts.length;
        return `<tr>
          <td style="color:${m.color};font-size:10px;padding:3px 8px">${m.label}</td>
          <td class="drug-table__num">${_trafFmtV(latest.value)} <span style="font-size:9px;color:#6b7a99">${latest.year}</span></td>
          <td class="drug-table__num">${_trafFmtV(maxPt.value)} <span style="font-size:9px;color:#6b7a99">(${maxPt.year})</span></td>
          <td class="drug-table__num">${_trafFmtV(minPt.value)} <span style="font-size:9px;color:#6b7a99">(${minPt.year})</span></td>
          <td class="drug-table__num">${_trafFmtV(avg)}</td>
        </tr>`;
      }).join('');
      tableArea.innerHTML = `<table class="drug-table">
        <thead><tr>
          <th style="text-align:left;font-size:9px;letter-spacing:.08em;color:#6b7a99;padding:4px 8px">SEX</th>
          <th style="font-size:9px;letter-spacing:.08em;color:#6b7a99">LATEST</th>
          <th style="font-size:9px;letter-spacing:.08em;color:#6b7a99">MAX</th>
          <th style="font-size:9px;letter-spacing:.08em;color:#6b7a99">MIN</th>
          <th style="font-size:9px;letter-spacing:.08em;color:#6b7a99">MEAN</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p style="font-size:9px;color:#4a4f63;margin-top:6px;font-family:'Courier New',monospace">Source: UNODC Firearms Trafficking. ${escapeHtml(countryName)}.</p>`;
    }
  }
  if (statusEl) { statusEl.textContent = 'LOADED'; statusEl.className = 'module__status'; }
}

// ── HUMAN TRAFFICKING init & render ───────────────────────────

function _trafHuInitControls(container, data) {
  const $ = id => container.querySelector(`#${id}`);

  const allInds = _trafUniq(data, 'indicator');
  const initInd = allInds[0] || '';
  const allDims = _trafUniq(data, 'dimension', { indicator: initInd });
  const initDim = allDims.includes('Total') ? 'Total' : (allDims[0] || '');
  const allCats = _trafUniq(data, 'category', { indicator: initInd, dimension: initDim });
  const initCat = allCats.includes('Total') ? 'Total' : (allCats[0] || '');
  const allAges = _trafUniq(data, 'age', { indicator: initInd });
  const initAge = allAges.includes('Total') ? 'Total' : (allAges[0] || '');
  const allSexes = _trafUniq(data, 'sex', { indicator: initInd });
  const initSex = allSexes.includes('Total') ? 'Total' : (allSexes[0] || '');
  const availYears = [...new Set(data.map(r => r.year))].filter(Boolean).sort((a,b)=>a-b);
  const initYear = availYears[availYears.length - 1] || null;

  _trafCtx.hu = {
    indicator: initInd, dimension: initDim, category: initCat,
    age: initAge, sex: initSex, year: initYear,
    activeSexes: new Set(['Total']),
    showMax: false,
  };

  const indSel = $('traf-hu-indicator');
  if (indSel) {
    indSel.innerHTML = allInds.map(i => `<option value="${escapeHtml(i)}">${escapeHtml(i)}</option>`).join('');
    indSel.value = initInd;
    indSel.addEventListener('change', () => {
      _trafCtx.hu.indicator = indSel.value;
      const dims = _trafUniq(data, 'dimension', { indicator: _trafCtx.hu.indicator });
      _trafCtx.hu.dimension = _trafRebuildSel($('traf-hu-dimension'), dims, _trafCtx.hu.dimension);
      const cats = _trafUniq(data, 'category', { indicator: _trafCtx.hu.indicator, dimension: _trafCtx.hu.dimension });
      _trafCtx.hu.category = _trafRebuildSel($('traf-hu-category'), cats, _trafCtx.hu.category);
      const ages = _trafUniq(data, 'age', { indicator: _trafCtx.hu.indicator });
      _trafCtx.hu.age = _trafRebuildSel($('traf-hu-age'), ages, _trafCtx.hu.age);
      renderTrafHuPane();
    });
  }

  const dimSel = $('traf-hu-dimension');
  if (dimSel) {
    dimSel.innerHTML = allDims.map(d => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
    dimSel.value = initDim;
    dimSel.addEventListener('change', () => {
      _trafCtx.hu.dimension = dimSel.value;
      const cats = _trafUniq(data, 'category', { indicator: _trafCtx.hu.indicator, dimension: _trafCtx.hu.dimension });
      _trafCtx.hu.category = _trafRebuildSel($('traf-hu-category'), cats, _trafCtx.hu.category);
      renderTrafHuPane();
    });
  }

  const catSel = $('traf-hu-category');
  if (catSel) {
    catSel.innerHTML = allCats.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    catSel.value = initCat;
    catSel.addEventListener('change', () => { _trafCtx.hu.category = catSel.value; renderTrafHuPane(); });
  }

  const ageSel = $('traf-hu-age');
  if (ageSel) {
    ageSel.innerHTML = allAges.map(a => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`).join('');
    ageSel.value = initAge;
    ageSel.addEventListener('change', () => { _trafCtx.hu.age = ageSel.value; renderTrafHuPane(); });
  }

  const sexSel = $('traf-hu-sex');
  if (sexSel) {
    sexSel.innerHTML = allSexes.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
    sexSel.value = initSex;
    sexSel.addEventListener('change', () => { _trafCtx.hu.sex = sexSel.value; renderTrafHuPane(); });
  }

  const yearSel = $('traf-hu-year');
  if (yearSel) {
    yearSel.innerHTML = availYears.map(y => `<option value="${y}">${y}</option>`).join('');
    if (initYear) yearSel.value = initYear;
    yearSel.addEventListener('change', () => { _trafCtx.hu.year = parseInt(yearSel.value); renderTrafHuPane(); });
  }

  // MAX/MIN toggle
  const rangeBtn = $('traf-hu-range-btn');
  if (rangeBtn) {
    rangeBtn.textContent = 'SHOW MAX';
    rangeBtn.addEventListener('click', () => {
      _trafCtx.hu.showMax = !_trafCtx.hu.showMax;
      rangeBtn.textContent = _trafCtx.hu.showMax ? 'SHOW MIN' : 'SHOW MAX';
      renderTrafHuPane();
    });
  }

  // Sex toggles (country view)
  const togDiv = $('traf-hu-sex-toggles');
  if (togDiv) {
    togDiv.innerHTML = TRAF_HU_SEXES.map(m =>
      `<button class="drug-tab traf-hu-sex-btn" data-sex="${m.sex}" style="opacity:${m.sex==='Total'?'1':'0.35'};color:#dbfcff;border-color:#00dbe9">${m.label}</button>`
    ).join('');
    togDiv.querySelectorAll('.traf-hu-sex-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const sex = btn.dataset.sex;
        if (_trafCtx.hu.activeSexes.has(sex)) {
          if (_trafCtx.hu.activeSexes.size > 1) _trafCtx.hu.activeSexes.delete(sex);
        } else {
          _trafCtx.hu.activeSexes.add(sex);
        }
        togDiv.querySelectorAll('.traf-hu-sex-btn').forEach(b => {
          b.style.opacity = _trafCtx.hu.activeSexes.has(b.dataset.sex) ? '1' : '0.35';
        });
        renderTrafHuPane();
      });
    });
  }
}

async function renderTrafHuPane() {
  if (!_trafCtx) return;
  const { container, huData, iso3, countryName } = _trafCtx;
  const { indicator, dimension, category, age, sex, year, activeSexes, showMax } = _trafCtx.hu;
  const $ = id => container.querySelector(`#${id}`);
  const titleEl   = $('traf-title');
  const statusEl  = $('traf-status');
  const chartArea = $('traf-hu-chart-area');
  const tableArea = $('traf-hu-table-area');
  const yearCtrl  = $('traf-hu-year-ctrl');
  const dimCtrl   = $('traf-hu-dim-ctrl');
  const catCtrl   = $('traf-hu-cat-ctrl');
  const sexCtrl   = $('traf-hu-sex-ctrl');
  const togDiv    = $('traf-hu-sex-toggles');
  const rangeBtn  = $('traf-hu-range-btn');
  if (chartArea) chartArea.innerHTML = '';
  if (tableArea) tableArea.innerHTML = '';
  if (titleEl) { titleEl.dataset.scramble = 'HUMAN TRAFFICKING — UNODC'; scramble(titleEl, 'HUMAN TRAFFICKING — UNODC', { duration: 600 }); }
  if (statusEl) { statusEl.textContent = 'LOADING…'; statusEl.className = 'module__status loading'; }

  if (!iso3) {
    // World view: dim=Total, cat=Total forced; table only (no chart)
    if (chartArea) chartArea.style.display = 'none';
    if (yearCtrl) yearCtrl.style.display = '';
    if (dimCtrl)  dimCtrl.style.display  = 'none';
    if (catCtrl)  catCtrl.style.display  = 'none';
    if (sexCtrl)  sexCtrl.style.display  = '';
    if (togDiv)   togDiv.style.display   = 'none';
    if (rangeBtn) rangeBtn.style.display = 'inline-block';

    const worldDim = 'Total';
    const worldCat = 'Total';

    const yearSel = $('traf-hu-year');
    const availYrs = [...new Set(
      huData.filter(r => r.indicator === indicator && r.dimension === worldDim &&
                         r.category === worldCat && r.age === age && r.sex === sex)
            .map(r => r.year)
    )].filter(Boolean).sort((a,b)=>a-b);
    if (yearSel) {
      yearSel.innerHTML = availYrs.map(y => `<option value="${y}">${y}</option>`).join('');
      if (!availYrs.includes(_trafCtx.hu.year)) _trafCtx.hu.year = availYrs[availYrs.length-1] || null;
      if (_trafCtx.hu.year) yearSel.value = _trafCtx.hu.year;
    }
    const selYear = _trafCtx.hu.year;

    const filtered = huData.filter(r =>
      r.indicator === indicator && r.dimension === worldDim && r.category === worldCat &&
      r.age === age && r.sex === sex && r.year === selYear
    );

    // Sort by effective value
    const sorted = [...filtered]
      .map(r => ({ ...r, _eff: _trafHuVal(r, showMax) }))
      .filter(r => r._eff != null)
      .sort((a,b) => b._eff - a._eff)
      .slice(0, 25);

    if (!sorted.length) {
      if (tableArea) tableArea.innerHTML = '<p class="text-dim">No data for this selection.</p>';
      if (statusEl) { statusEl.textContent = 'NO DATA'; statusEl.className = 'module__status'; }
      return;
    }

    if (tableArea) {
      const rows = sorted.map(r =>
        `<tr>
          <td style="font-size:10px;padding:3px 8px">${escapeHtml(r.country)}</td>
          <td class="drug-table__num">${r.is_lt5 ? '&lt;5' : _trafFmtV(r.value)}</td>
        </tr>`
      ).join('');
      tableArea.innerHTML = `<table class="drug-table">
        <thead><tr>
          <th style="text-align:left;font-size:9px;letter-spacing:.08em;color:#6b7a99;padding:4px 8px">COUNTRY</th>
          <th style="font-size:9px;letter-spacing:.08em;color:#6b7a99">COUNTS ${showMax ? '(MAX)' : '(MIN)'}</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p style="font-size:9px;color:#4a4f63;margin-top:6px;font-family:'Courier New',monospace">Source: UNODC TiP. Year: ${selYear}. &lt;5 shown as ${showMax?'5':'1'}. Top 25 shown.</p>`;
    }
  } else {
    // Country view: all dim/cat dropdowns available; sex toggles; range btn
    if (chartArea) chartArea.style.display = '';
    if (yearCtrl) yearCtrl.style.display = 'none';
    if (dimCtrl)  dimCtrl.style.display  = '';
    if (catCtrl)  catCtrl.style.display  = '';
    if (sexCtrl)  sexCtrl.style.display  = 'none';
    if (togDiv)   togDiv.style.display   = 'flex';
    if (rangeBtn) rangeBtn.style.display = 'inline-block';

    const countryRows = huData.filter(r =>
      r.iso3 === iso3 && r.indicator === indicator && r.dimension === dimension && r.category === category && r.age === age
    );

    if (!countryRows.length) {
      if (tableArea) tableArea.innerHTML = '<p class="text-dim">No human trafficking data for this country.</p>';
      if (statusEl) { statusEl.textContent = 'NO DATA'; statusEl.className = 'module__status'; }
      return;
    }

    const activeSeries = TRAF_HU_SEXES
      .filter(m => activeSexes.has(m.sex))
      .map(m => ({
        label: m.label, color: m.color,
        data: countryRows.filter(r => r.sex === m.sex)
                         .map(r => ({ year: r.year, value: _trafHuVal(r, showMax) }))
                         .filter(p => p.value != null)
                         .sort((a,b) => a.year - b.year),
      }))
      .filter(s => s.data.length > 0);

    if (chartArea) {
      if (activeSeries.length) await drawLine(chartArea, activeSeries, { yLabel: 'count', curve: 'linear' });
      else chartArea.innerHTML = '<p class="text-dim">Select at least one series.</p>';
    }

    if (tableArea) {
      const rows = TRAF_HU_SEXES.map(m => {
        const pts = countryRows.filter(r => r.sex === m.sex)
                               .map(r => ({ year: r.year, value: _trafHuVal(r, showMax), is_lt5: r.is_lt5 }))
                               .filter(p => p.value != null)
                               .sort((a,b)=>a.year-b.year);
        if (!pts.length) return '';
        const latest = pts[pts.length-1];
        const maxPt  = pts.reduce((a,b) => a.value >= b.value ? a : b);
        const minPt  = pts.reduce((a,b) => a.value <= b.value ? a : b);
        const avg    = pts.reduce((s,p)=>s+p.value,0)/pts.length;
        const fmtPt  = p => p.is_lt5 ? '&lt;5' : _trafFmtV(p.value);
        return `<tr>
          <td style="color:${m.color};font-size:10px;padding:3px 8px">${m.label}</td>
          <td class="drug-table__num">${fmtPt(latest)} <span style="font-size:9px;color:#6b7a99">${latest.year}</span></td>
          <td class="drug-table__num">${fmtPt(maxPt)} <span style="font-size:9px;color:#6b7a99">(${maxPt.year})</span></td>
          <td class="drug-table__num">${fmtPt(minPt)} <span style="font-size:9px;color:#6b7a99">(${minPt.year})</span></td>
          <td class="drug-table__num">${_trafFmtV(avg)}</td>
        </tr>`;
      }).join('');
      tableArea.innerHTML = `<table class="drug-table">
        <thead><tr>
          <th style="text-align:left;font-size:9px;letter-spacing:.08em;color:#6b7a99;padding:4px 8px">SEX</th>
          <th style="font-size:9px;letter-spacing:.08em;color:#6b7a99">LATEST</th>
          <th style="font-size:9px;letter-spacing:.08em;color:#6b7a99">MAX</th>
          <th style="font-size:9px;letter-spacing:.08em;color:#6b7a99">MIN</th>
          <th style="font-size:9px;letter-spacing:.08em;color:#6b7a99">MEAN</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p style="font-size:9px;color:#4a4f63;margin-top:6px;font-family:'Courier New',monospace">Source: UNODC TiP. ${escapeHtml(countryName)}. &lt;5 shown as ${showMax?'5 (MAX)':'1 (MIN)'}.</p>`;
    }
  }
  if (statusEl) { statusEl.textContent = 'LOADED'; statusEl.className = 'module__status'; }
}

// ── WILDLIFE init & render ────────────────────────────────────

function _trafWlInitControls(container, data) {
  const $ = id => container.querySelector(`#${id}`);

  const allTax    = _trafUniq(data, 'taxonomic');
  const initTax   = allTax[0] || '';
  const allSeries = _trafUniq(data, 'series', { taxonomic: initTax });
  const initSer   = allSeries[0] || '';

  _trafCtx.wl = { taxonomic: initTax, series: initSer };

  const taxSel = $('traf-wl-taxonomic');
  if (taxSel) {
    taxSel.innerHTML = allTax.map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('');
    taxSel.value = initTax;
    taxSel.addEventListener('change', () => {
      _trafCtx.wl.taxonomic = taxSel.value;
      const sers = _trafUniq(data, 'series', { taxonomic: _trafCtx.wl.taxonomic });
      _trafCtx.wl.series = _trafRebuildSel($('traf-wl-series'), sers, _trafCtx.wl.series);
      renderTrafWlPane();
    });
  }

  const serSel = $('traf-wl-series');
  if (serSel) {
    serSel.innerHTML = allSeries.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
    serSel.value = initSer;
    serSel.addEventListener('change', () => { _trafCtx.wl.series = serSel.value; renderTrafWlPane(); });
  }
}

async function renderTrafWlPane() {
  if (!_trafCtx) return;
  const { container, wlData, iso3, countryName, unodcRegions } = _trafCtx;
  const { taxonomic, series } = _trafCtx.wl;
  const $ = id => container.querySelector(`#${id}`);
  const titleEl   = $('traf-title');
  const statusEl  = $('traf-status');
  const chartArea = $('traf-wl-chart-area');
  const tableArea = $('traf-wl-table-area');
  const wlCtrl = container.querySelector('#traf-wildlife-pane .drug-controls');
  if (chartArea) chartArea.innerHTML = '';
  if (tableArea) tableArea.innerHTML = '';
  if (titleEl) { titleEl.dataset.scramble = 'WILDLIFE TRAFFICKING — UNODC'; scramble(titleEl, 'WILDLIFE TRAFFICKING — UNODC', { duration: 600 }); }
  if (statusEl) { statusEl.textContent = 'LOADING…'; statusEl.className = 'module__status loading'; }

  // Short display label for series
  const serLabel = series.includes('Kilogram') ? 'Kg Equivalent' : 'Number';

  if (!iso3) {
    // World view: time series chart + regional table
    if (chartArea) chartArea.style.display = '';
    if (wlCtrl)   wlCtrl.style.display    = '';
    const worldRows = wlData.filter(r =>
      r.geo === 'World' && r.taxonomic === taxonomic && r.series === series && r.year != null
    ).sort((a,b) => a.year - b.year);

    if (!worldRows.length) {
      if (chartArea) chartArea.innerHTML = '<p class="text-dim">No global time series for this selection.</p>';
      if (statusEl) { statusEl.textContent = 'NO DATA'; statusEl.className = 'module__status'; }
      return;
    }

    if (chartArea) {
      await drawLine(chartArea, [{ label: `${taxonomic} (${serLabel})`, data: worldRows.map(r => ({ year: r.year, value: r.value })), color: '#00dbe9' }], { yLabel: serLabel, curve: 'linear' });
    }

    // Regional breakdown table (2015-2021 aggregates)
    const regionRows = wlData.filter(r =>
      r.geo !== 'World' && r.taxonomic === taxonomic && r.series === series && r.year == null
    ).sort((a,b) => b.value - a.value);

    if (tableArea) {
      if (regionRows.length) {
        const rows = regionRows.map(r =>
          `<tr><td style="font-size:10px;padding:3px 8px">${escapeHtml(r.geo)}</td>
                <td class="drug-table__num">${_trafFmtV(r.value)}</td>
                <td style="font-size:9px;color:#6b7a99;padding:3px 8px">${escapeHtml(r.year_range || '2015-2021')}</td></tr>`
        ).join('');
        tableArea.innerHTML = `<table class="drug-table">
          <thead><tr>
            <th style="text-align:left;font-size:9px;letter-spacing:.08em;color:#6b7a99;padding:4px 8px">SUBREGION</th>
            <th style="font-size:9px;letter-spacing:.08em;color:#6b7a99">${escapeHtml(serLabel.toUpperCase())}</th>
            <th style="font-size:9px;letter-spacing:.08em;color:#6b7a99">PERIOD</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <p style="font-size:9px;color:#4a4f63;margin-top:6px;font-family:'Courier New',monospace">Source: UNODC Wildlife Trafficking. Subregion aggregates 2015-2021.</p>`;
      } else {
        tableArea.innerHTML = '<p class="text-dim">No subregional breakdown available.</p>';
      }
    }
  } else {
    // Country view: hide chart and dropdowns; show subregional table only
    if (chartArea) { chartArea.style.display = 'none'; chartArea.innerHTML = ''; }
    if (wlCtrl)   wlCtrl.style.display = 'none';

    const subregion = (unodcRegions[iso3] || unodcRegions[iso3?.toUpperCase()] || {}).subregion || '';
    const regionRow = wlData.find(r =>
      r.geo === subregion && r.taxonomic === taxonomic && r.series === series && r.year == null
    );

    if (tableArea) {
      if (!subregion) {
        tableArea.innerHTML = '<p class="text-dim">Subregion data not available for this country.</p>';
      } else if (!regionRow) {
        tableArea.innerHTML = `<p class="text-dim">No wildlife data for subregion: ${escapeHtml(subregion)}.</p>`;
      } else {
        // Show all taxonomic groups for this subregion
        const allForRegion = wlData.filter(r =>
          r.geo === subregion && r.series === series && r.year == null
        ).sort((a,b) => b.value - a.value);
        const rows = allForRegion.map(r => {
          const highlight = r.taxonomic === taxonomic ? 'background:#0d2235' : '';
          return `<tr style="${highlight}">
            <td style="font-size:10px;padding:3px 8px">${escapeHtml(r.taxonomic)}</td>
            <td class="drug-table__num">${_trafFmtV(r.value)}</td>
          </tr>`;
        }).join('');
        tableArea.innerHTML = `
          <p style="font-size:10px;color:#6b7a99;margin-bottom:8px">Subregion: <strong style="color:#00dbe9">${escapeHtml(subregion)}</strong> — period 2015-2021</p>
          <table class="drug-table">
            <thead><tr>
              <th style="text-align:left;font-size:9px;letter-spacing:.08em;color:#6b7a99;padding:4px 8px">TAXONOMIC GROUP</th>
              <th style="font-size:9px;letter-spacing:.08em;color:#6b7a99">${escapeHtml(serLabel.toUpperCase())}</th>
            </tr></thead>
            <tbody>${rows}</tbody>
          </table>
          <p style="font-size:9px;color:#4a4f63;margin-top:6px;font-family:'Courier New',monospace">Source: UNODC Wildlife Trafficking. ${escapeHtml(countryName)} → ${escapeHtml(subregion)}.</p>`;
      }
    }
  }
  if (statusEl) { statusEl.textContent = 'LOADED'; statusEl.className = 'module__status'; }
}

// ── Trafficking section mount & update ────────────────────────

function initTrafSection(container, traffickingStats, unodcRegions) {
  const faData = traffickingStats?.firearms         || [];
  const huData = traffickingStats?.human_trafficking || [];
  const wlData = traffickingStats?.wildlife_trafficking || [];

  _trafCtx = {
    container, faData, huData, wlData, unodcRegions,
    iso2: null, iso3: null, countryName: null,
    activeTab: 'firearms',
    fa: {}, hu: {}, wl: {},
  };

  const $ = id => container.querySelector(`#${id}`);

  // Tab switching
  const showPane = (tab) => {
    _trafCtx.activeTab = tab;
    ['firearms', 'human', 'wildlife'].forEach(t => {
      const pane = $(`traf-${t}-pane`);
      const btn  = $(`traf-tab-${t}`);
      if (pane) pane.style.display = t === tab ? 'block' : 'none';
      if (btn)  btn.classList.toggle('active', t === tab);
    });
    if (tab === 'firearms') renderTrafFaPane();
    else if (tab === 'human') renderTrafHuPane();
    else renderTrafWlPane();
  };

  ['firearms', 'human', 'wildlife'].forEach(t => {
    const btn = $(`traf-tab-${t}`);
    if (btn) btn.addEventListener('click', () => showPane(t));
  });

  // Init each sub-section controls
  _trafFaInitControls(container, faData);
  _trafHuInitControls(container, huData);
  _trafWlInitControls(container, wlData);

  // Initial render
  renderTrafFaPane();
}

function updateTrafSection(iso2, iso3, countryName) {
  if (!_trafCtx) return;
  _trafCtx.iso2 = iso2;
  _trafCtx.iso3 = iso3;
  _trafCtx.countryName = countryName;

  if (_trafCtx.activeTab === 'firearms') renderTrafFaPane();
  else if (_trafCtx.activeTab === 'human') renderTrafHuPane();
  else renderTrafWlPane();
}

// ── Mount / teardown ──────────────────────────────────────────

// ── Indicator grid renderer ───────────────────────────────────

function renderIndicatorsGrid(container, indicators, countryName, iso2) {
  const title   = container.querySelector('#indicators-title');
  const status  = container.querySelector('#indicators-status');
  const grid    = container.querySelector('#indicators-grid');
  if (!grid) return;

  const _indTitle = countryName ? `${countryName.toUpperCase()} — INDICATORS` : 'INDICATORS — WORLD';
  if (title)  { title.dataset.scramble = _indTitle; scramble(title, _indTitle, { duration: 600 }); }
  if (status) { status.textContent = 'LOADED'; status.className = 'module__status'; }

  const LABEL_MAP = {
    population:        'POPULATION',
    netMigration:      'NET MIGRATION RATE',
    religions:         'RELIGIONS',
    gdp:               'GDP (USD BN)',
    gdpPerCapita:      'GDP / CAPITA',
    gdpGrowth:         'GDP GROWTH',
    inflation:         'INFLATION',
    publicDebt:        'PUBLIC DEBT',
    giniIndex:         'GINI INDEX',
    povertyLine:       'BELOW POVERTY LINE',
    unemployment:      'UNEMPLOYMENT',
    youthUnemployment: 'YOUTH UNEMPLOYMENT',
    lifeExpectancy:    'LIFE EXPECTANCY',
    tobaccoUse:        'TOBACCO USE (TOTAL)',
    alcoholUse:        'ALCOHOL (PER CAPITA)',
    obesity:           'OBESITY RATE',
    mothersAge:        "MOTHER'S 1ST BIRTH AGE",
    maternalMortality: 'MATERNAL MORTALITY',
    infantMortality:   'INFANT MORTALITY',
    deathRate:         'DEATH RATE',
    codInjury:         'CAUSE OF DEATH — INJURY',
    codNonComm:        'CAUSE OF DEATH — NON-COMMUNICABLE',
    codComm:           'CAUSE OF DEATH — COMMUNICABLE',
    codOther:          'CAUSE OF DEATH — OTHER',
  };

  const SECTIONS = [
    { label: 'DEMOGRAPHICS', keys: ['population', 'netMigration', 'religions'] },
    { label: 'ECONOMY',      keys: ['gdp', 'gdpPerCapita', 'gdpGrowth', 'inflation', 'publicDebt', 'giniIndex', 'povertyLine', 'unemployment', 'youthUnemployment'] },
    { label: 'HEALTH',       keys: ['lifeExpectancy', 'tobaccoUse', 'alcoholUse', 'obesity', 'mothersAge', 'maternalMortality', 'infantMortality', 'deathRate', 'codInjury', 'codNonComm', 'codComm', 'codOther'] },
  ];

  const SEC_HDR = `border-top:1px solid #1e2a3a;font-size:9px;letter-spacing:.12em;color:#4a9caa;padding:var(--space-3) 0 var(--space-2);grid-column:1/-1;text-transform:uppercase`;

  const COD_KEYS = new Set(['codInjury', 'codNonComm', 'codComm', 'codOther']);

  const renderItem = (k, inCodGroup = false) => {
    const val      = indicators[k];
    const worldVal = (worldIndicators && worldIndicators !== indicators && worldIndicators[k] != null)
      ? worldIndicators[k] : null;
    const wide = !inCodGroup && k === 'religions';
    // Inside the CoD group strip the shared prefix — the group header already says "CAUSE OF DEATH"
    const lbl = inCodGroup ? LABEL_MAP[k].replace('CAUSE OF DEATH — ', '') : LABEL_MAP[k];
    return `
        <div class="oracle-indicator-item"${wide ? ' style="grid-column:1/-1"' : ''}>
          <span class="uppercase-label text-muted" style="font-size:10px">${lbl}</span>
          <span class="data-value" style="font-size:${wide ? '11' : '13'}px">${escapeHtml(String(val))}</span>
          ${worldVal != null ? `<span style="font-size:9px;color:#4a9caa;margin-top:2px;display:block">⊕ ${escapeHtml(String(worldVal))} WORLD</span>` : ''}
        </div>`;
  };

  const html = SECTIONS.map(({ label, keys }) => {
    const regularKeys = keys.filter(k => !COD_KEYS.has(k) && indicators[k] != null);
    const codKeys     = keys.filter(k =>  COD_KEYS.has(k) && indicators[k] != null);

    // Split regular keys into non-wide (inline grid items) and wide (full-span, e.g. religions)
    const nonWideKeys = regularKeys.filter(k => k !== 'religions');
    const wideKeys    = regularKeys.filter(k => k === 'religions');

    const nonWideHtml = nonWideKeys.map(k => renderItem(k)).join('');
    const wideHtml = wideKeys.map(k => renderItem(k)).join('');

    let codGroupHtml = '';
    if (codKeys.length) {
      const codItemsHtml = codKeys.map(k => renderItem(k, true)).join('');
      codGroupHtml = `
        <div style="grid-column:1/-1;border:1px solid #1e2a3a;border-radius:4px;padding:var(--space-3);margin-top:var(--space-2)">
          <p style="font-size:9px;letter-spacing:.1em;color:#4a9caa;text-transform:uppercase;margin-bottom:var(--space-2)">CAUSE OF DEATH</p>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:var(--space-3)">
            ${codItemsHtml}
          </div>
        </div>`;
    }

    const sectionHtml = nonWideHtml + wideHtml + codGroupHtml;
    if (!sectionHtml) return '';
    return `<div style="${SEC_HDR}">${label}</div>${sectionHtml}`;
  }).join('');

  // Flag row — sits before everything else in the grid as a standalone first item.
  // The DEMOGRAPHICS section header (grid-column:1/-1) forces a new row after it.
  const flagRowHtml = iso2
    ? `<div class="oracle-indicator-item" style="align-items:flex-start">
         <img src="https://flagcdn.com/w80/${iso2.toLowerCase()}.png" alt="${escapeHtml(countryName || '')}"
           style="max-height:44px;border-radius:3px;opacity:0.9;object-fit:cover" />
       </div>`
    : '';

  grid.innerHTML = (flagRowHtml + html) || '<p class="text-dim">No indicator data available</p>';
}

// ── Oracle map initialiser ────────────────────────────────────

let oracleMap     = null;  // overview map (center panel)
let oracleZoomMap = null;  // detail/zoom map (right panel)
let ovGrid        = null;  // GeoGrid for overview map
let zmGrid        = null;  // GeoGrid for detail/zoom map
let oracleMapEl   = null;
let selectedISO2  = null;
const dotMarkers  = new Map(); // iso2 → marker wrapper <div>

async function initOracleMap(container, onCountryClick) {
  const mapEl     = container.querySelector('#oracle-map');
  const zoomMapEl = container.querySelector('#oracle-map-zoom');
  if (!mapEl || typeof maplibregl === 'undefined') {
    if (mapEl) mapEl.textContent = 'Map library not loaded. Include MapLibre GL in index.html.';
    return;
  }

  // Destroy any lingering instances (e.g. on hot-reload)
  if (ovGrid)        { try { ovGrid.remove();        } catch (_) {} ovGrid        = null; }
  if (zmGrid)        { try { zmGrid.remove();        } catch (_) {} zmGrid        = null; }
  if (oracleMap)     { try { oracleMap.remove(); }     catch (_) {} oracleMap     = null; }
  if (oracleZoomMap) { try { oracleZoomMap.remove(); } catch (_) {} oracleZoomMap = null; }

  // Factory — called fresh each time to avoid MapLibre mutating the object between style reloads
  const makeDarkStyle = () => ({
    version: 8,
    sources: {
      osm: {
        type: 'raster',
        tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
        tileSize: 256,
        attribution: '© OpenStreetMap contributors',
      },
      satellite: {
        type: 'raster',
        tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
        tileSize: 256,
        attribution: '© Esri',
      },
    },
    layers: [
      { id: 'background',      type: 'background', paint: { 'background-color': '#0a0c14' } },
      { id: 'osm-tiles',       type: 'raster', source: 'osm',       paint: { 'raster-opacity': 0.02 } },
      { id: 'satellite-tiles', type: 'raster', source: 'satellite', paint: { 'raster-opacity': 0 } },
    ],
  });

  const GEO_URL     = 'https://raw.githubusercontent.com/datasets/geo-countries/master/data/countries.geojson';
  const ZM_DARK_URL = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
  const SAT_URL     = 'https://geoserveis.icgc.cat/contextmaps/icgc_orto_estandard_gris.json';

  // ── Create both maps ───────────────────────────────────────────────────
  oracleMap = new maplibregl.Map({
    container: mapEl,
    style: makeDarkStyle(),
    center: [0, 20],
    zoom: 1.5,
    minZoom: 0.5,
    maxZoom: 10,
    attributionControl: false,
  });

  ovGrid = new GeoGrid({
    map: oracleMap,
    gridStyle:  { color: 'rgba(0, 219, 233, 0.3)', width: 0.6, dasharray: [4, 8] },
    labelStyle: { color: 'rgba(0, 219, 233, 0.5)', fontSize: '9px', fontFamily: 'monospace', textShadow: '0 0 4px rgba(0,0,0,0.9)' },
    zoomLevelRange: [1, 12],
  });

  if (zoomMapEl) {
    oracleZoomMap = new maplibregl.Map({
      container: zoomMapEl,
      style: SAT_URL,
      center: [0, 20],
      zoom: 1.5,
      minZoom: 0.5,
      maxZoom: 15,
      attributionControl: false,
    });

    zmGrid = new GeoGrid({
      map: oracleZoomMap,
      gridStyle:  { color: 'rgba(255, 255, 255, 0.4)', width: 0.6, dasharray: [4, 8] },
      labelStyle: { color: 'rgba(255, 255, 255, 0.6)', fontSize: '9px', fontFamily: 'monospace', textShadow: '0 0 4px rgba(0,0,0,0.9)' },
      zoomLevelRange: [1, 18],
    });
  }

  // ── Helper: add country layers to a map ────────────────────────────────
  // pfx is used as both source ID and layer ID prefix to keep maps independent
  // showFill=false on detail map so underlying basemap labels remain visible
  // showBorder=false on detail map — satellite imagery provides its own visual context
  function addCountryLayers(map, pfx, showFill = true, insertBefore = undefined, showBorder = showFill) {
    map.addSource(pfx, { type: 'geojson', data: GEO_URL });

    // Dark fill (skipped for detail map — lets the basemap labels show through)
    if (showFill) {
      map.addLayer({
        id: `${pfx}-fill`, type: 'fill', source: pfx,
        paint: { 'fill-color': '#1a2035', 'fill-opacity': 0.7 },
      }, insertBefore);
    }

    // Country borders (skipped for detail map — avoids distracting lines over satellite)
    if (showBorder) {
      map.addLayer({
        id: `${pfx}-border`, type: 'line', source: pfx,
        paint: { 'line-color': '#00dbe9', 'line-width': 0.4, 'line-opacity': 0.5 },
      });
    }

    // Selection highlight (cyan fill, initially empty filter)
    map.addLayer({
      id: `${pfx}-selected`, type: 'fill', source: pfx,
      paint: { 'fill-color': '#00dbe9', 'fill-opacity': 0.25 },
      filter: ['==', 'ISO_A2', ''],
    });

    // Selection border (brighter outline for selected country)
    map.addLayer({
      id: `${pfx}-sel-border`, type: 'line', source: pfx,
      paint: { 'line-color': '#00dbe9', 'line-width': 1.5, 'line-opacity': 0.9 },
      filter: ['==', 'ISO_A2', ''],
    });
  }

  // Change all symbol-layer labels to English (OpenMapTiles-based styles store 'name:en').
  // Called after loading any URL-based basemap (satellite / dark-matter).
  function setLabelsEnglish(map) {
    try {
      const style = map.getStyle();
      if (!style?.layers) return;
      style.layers.forEach(layer => {
        if (layer.type === 'symbol' && layer.layout?.['text-field']) {
          map.setLayoutProperty(layer.id, 'text-field', [
            'coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name'],
          ]);
        }
      });
    } catch (_) {}
  }

  // ── Centralised selection logic ────────────────────────────────────────

  // Fly the zoom map to a country's centroid using the hardcoded ORACLE_CENTROIDS lookup.
  function applyZoomBounds(iso2) {
    const coords = ORACLE_CENTROIDS[iso2];
    if (!coords || !oracleZoomMap) return;
    const doFly = () => oracleZoomMap.flyTo({ center: coords, zoom: 5, duration: 800 });
    if (oracleZoomMap.isStyleLoaded()) doFly();
    else oracleZoomMap.once('idle', doFly);
  }

  function selectCountry(iso2, name, clickedFeature = null) {
    selectedISO2 = iso2;

    // Highlight + pan (no zoom) on overview map so the selected country stays in view
    if (oracleMap?.isStyleLoaded()) {
      try { oracleMap.setFilter('ov-selected',   ['==', 'ISO_A2', iso2]); } catch (_) {}
      try { oracleMap.setFilter('ov-sel-border', ['==', 'ISO_A2', iso2]); } catch (_) {}
      const centroid = ORACLE_CENTROIDS[iso2];
      if (centroid) oracleMap.easeTo({ center: centroid, duration: 600 });
    }
    // Update dot marker selection (DOM class toggle, always reliable)
    dotMarkers.forEach((el, k) => el.classList.toggle('oracle-dot--selected', k === iso2));

    // Highlight + zoom on detail map
    if (oracleZoomMap?.isStyleLoaded()) {
      try { oracleZoomMap.setFilter('zm-selected',   ['==', 'ISO_A2', iso2]); } catch (_) {}
      try { oracleZoomMap.setFilter('zm-sel-border', ['==', 'ISO_A2', iso2]); } catch (_) {}
      applyZoomBounds(iso2);
    }

    // Update module title
    const mapTitle = container.querySelector('#oracle-map-title');
    if (mapTitle) {
      const _mapTitle = `GLOBAL INTELLIGENCE MAP — ${name.toUpperCase()}`;
      mapTitle.dataset.scramble = _mapTitle;
      scramble(mapTitle, _mapTitle, { duration: 600 });
    }

    // Show reset button
    const resetBtn = container.querySelector('#btn-reset-country');
    if (resetBtn) resetBtn.style.display = '';

    // Sync country list highlight + scroll
    highlightListItem(iso2);

    // Trigger indicators update
    if (onCountryClick) onCountryClick(iso2, name);
  }

  function resetSelection() {
    selectedISO2 = null;
    const clearFilter = ['==', 'ISO_A2', ''];
    if (oracleMap?.isStyleLoaded()) {
      oracleMap.setFilter('ov-selected',   clearFilter);
      oracleMap.setFilter('ov-sel-border', clearFilter);
    }
    dotMarkers.forEach(el => el.classList.remove('oracle-dot--selected'));
    if (oracleZoomMap?.isStyleLoaded()) {
      oracleZoomMap.setFilter('zm-selected',   clearFilter);
      oracleZoomMap.setFilter('zm-sel-border', clearFilter);
      oracleZoomMap.flyTo({ center: [0, 20], zoom: 1.5, duration: 800 });
    }
    const mapTitle = container.querySelector('#oracle-map-title');
    if (mapTitle) {
      mapTitle.dataset.scramble = 'GLOBAL INTELLIGENCE MAP — WORLD';
      scramble(mapTitle, 'GLOBAL INTELLIGENCE MAP — WORLD', { duration: 600 });
    }
    const resetBtn = container.querySelector('#btn-reset-country');
    if (resetBtn) resetBtn.style.display = 'none';
    highlightListItem(null);
    if (onCountryClick) onCountryClick(null, null);
  }

  // ── Overview map: layers + events ─────────────────────────────────────
  oracleMap.on('load', () => {
    // Initial country layers for the dark (tactical) starting style.
    // Subsequent style changes are handled by setOvMode → once('idle').
    addCountryLayers(oracleMap, 'ov', true, 'osm-tiles');

    // Shared hover popup (positioned at the dot centroid)
    const hoverPopup = new maplibregl.Popup({
      closeButton: false, closeOnClick: false, className: 'map-popup', offset: 12,
    });

    // Add a DOM marker for every country using hardcoded centroids from ORACLE_CENTROIDS.
    // No network fetch, no querySourceFeatures — runs immediately after the style loads.
    dotMarkers.clear();
    COUNTRY_LIST.forEach(([iso3, name, iso2]) => {
      const coords = ORACLE_CENTROIDS[iso2];
      if (!coords) return;

      const el = document.createElement('div');
      el.className = 'oracle-dot';
      el.setAttribute('data-iso2', iso2);
      el.innerHTML = '<div class="oracle-dot__inner"></div>';

      // Hover: show popup
      el.addEventListener('mouseenter', () => {
        const content = document.createElement('div');
        content.style.cssText = 'font-size:10px;color:#c8d0df;font-family:"Courier New",monospace;letter-spacing:0.05em;white-space:nowrap;line-height:1.4';
        content.textContent = name;
        if (iso3) {
          const tag = document.createElement('span');
          tag.style.cssText = 'color:#00dbe9;margin-left:4px';
          tag.textContent = `(${iso3})`;
          content.appendChild(tag);
        }
        hoverPopup.setDOMContent(content).setLngLat(coords).addTo(oracleMap);
      });
      el.addEventListener('mouseleave', () => hoverPopup.remove());

      // Click: select country
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        selectCountry(iso2, name);
      });

      new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat(coords)
        .addTo(oracleMap);

      dotMarkers.set(iso2, el);
    });

    // Apply any pending selection queued before the map finished loading
    if (selectedISO2) {
      try { oracleMap.setFilter('ov-selected',   ['==', 'ISO_A2', selectedISO2]); } catch (_) {}
      try { oracleMap.setFilter('ov-sel-border', ['==', 'ISO_A2', selectedISO2]); } catch (_) {}
      dotMarkers.forEach((el, k) => el.classList.toggle('oracle-dot--selected', k === selectedISO2));
    }

    // Pre-select country if navigated from Wraith (sessionStorage bridge)
    const _preselectIso2 = sessionStorage.getItem('oracle-preselect-iso2');
    if (_preselectIso2) {
      sessionStorage.removeItem('oracle-preselect-iso2');
      const _found = COUNTRY_LIST.find(([, , i2]) => i2 === _preselectIso2.toUpperCase());
      if (_found) {
        const [, _name, _iso2] = _found;
        // Defer until the map is fully idle so isStyleLoaded() returns true
        // and easeTo() can pan the overview map to the selected country
        oracleMap.once('idle', () => selectCountry(_iso2, _name));
      }
    }
  });

  // ── Zoom map: layers only (read-only panel) ────────────────────────────
  if (oracleZoomMap) {
    oracleZoomMap.on('load', () => {
      // Country layers are added by the persistent on('style.load') handler below.
      // Apply any pending selection queued before the zoom map was ready
      oracleZoomMap.once('idle', () => {
        if (selectedISO2) {
          try { oracleZoomMap.setFilter('zm-selected',   ['==', 'ISO_A2', selectedISO2]); } catch (_) {}
          try { oracleZoomMap.setFilter('zm-sel-border', ['==', 'ISO_A2', selectedISO2]); } catch (_) {}
          applyZoomBounds(selectedISO2);
        }
        // Re-apply English labels after GeoGrid has added its layers on initial load
        if (zmMode !== 'dark') setLabelsEnglish(oracleZoomMap);
      });
    });
  }

  // ── Country list (left panel) ──────────────────────────────────────────
  const listEl   = container.querySelector('#oracle-country-list');
  const searchEl = container.querySelector('#oracle-country-search');

  function highlightListItem(iso2) {
    listEl?.querySelectorAll('li').forEach(li => {
      li.classList.toggle('active', li.dataset.iso2 === iso2);
    });
    if (iso2 && listEl) {
      const active = listEl.querySelector(`li[data-iso2="${iso2}"]`);
      if (active) active.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  if (listEl) {
    COUNTRY_LIST.forEach(([iso3, name, iso2]) => {
      const li = document.createElement('li');
      li.dataset.iso2 = iso2;
      li.dataset.name = name.toLowerCase();
      li.title        = `${name} (${iso3})`;
      li.textContent  = name;
      li.addEventListener('click', () => selectCountry(iso2, name));
      listEl.appendChild(li);
    });
  }

  if (searchEl) {
    searchEl.addEventListener('input', () => {
      const q = searchEl.value.toLowerCase().trim();
      listEl?.querySelectorAll('li').forEach(li => {
        li.style.display = (q && !li.dataset.name.includes(q)) ? 'none' : '';
      });
    });
  }

  // ── Per-map tile mode toggles ─────────────────────────────────────────
  const btnOvDark = container.querySelector('#btn-ov-dark');
  const btnOvSat  = container.querySelector('#btn-ov-sat');
  const btnZmDark = container.querySelector('#btn-map-dark');
  const btnZmSat  = container.querySelector('#btn-map-sat');

  let ovMode = 'dark';
  let zmMode = 'satellite'; // right map starts in satellite mode

  // Persistent style.load handler for the zoom (right) map.
  // The zoom map always uses URL-based styles (SAT_URL / ZM_DARK_URL) so style.load is
  // reliable there. The center map uses an inline object (makeDarkStyle) whose style.load
  // propagation is unreliable — it is handled via once('idle') inside setOvMode instead.
  if (oracleZoomMap) {
    oracleZoomMap.on('style.load', () => {
      // Re-add country layers (setStyle clears all custom sources/layers).
      if (!oracleZoomMap.getSource('zm')) {
        addCountryLayers(oracleZoomMap, 'zm', false, undefined, false);
        if (selectedISO2) {
          try { oracleZoomMap.setFilter('zm-selected',   ['==', 'ISO_A2', selectedISO2]); } catch (_) {}
          try { oracleZoomMap.setFilter('zm-sel-border', ['==', 'ISO_A2', selectedISO2]); } catch (_) {}
        }
      }
      // Always apply English labels when in satellite or dark-matter mode.
      if (zmMode !== 'dark') setLabelsEnglish(oracleZoomMap);
    });
  }

  function setOvMode(mode) {
    ovMode = mode;
    btnOvDark?.classList.toggle('active', mode === 'dark');
    btnOvSat?.classList.toggle('active',  mode !== 'dark');
    if (ovGrid) { try { ovGrid.remove(); } catch (_) {} }
    oracleMap.setStyle(mode === 'dark' ? makeDarkStyle() : SAT_URL);
    // once('idle') is registered AFTER setStyle() so the map is already in loading state.
    // idle fires when the new style is fully settled — reliable for both URL and inline styles.
    oracleMap.once('idle', () => {
      if (!oracleMap.getSource('ov')) {
        if (mode === 'dark') {
          // Tactical: add fill, border, and selection layers
          addCountryLayers(oracleMap, 'ov', true,
            oracleMap.getLayer('osm-tiles') ? 'osm-tiles' : undefined);
        } else {
          // Satellite: satellite imagery provides visual context — skip fill and border overlays
          addCountryLayers(oracleMap, 'ov', false, undefined, false);
        }
        if (selectedISO2) {
          try { oracleMap.setFilter('ov-selected',   ['==', 'ISO_A2', selectedISO2]); } catch (_) {}
          try { oracleMap.setFilter('ov-sel-border', ['==', 'ISO_A2', selectedISO2]); } catch (_) {}
        }
      }
      // Always apply English labels for non-dark styles (satellite basemap is ICGC/OpenMapTiles).
      if (mode !== 'dark') setLabelsEnglish(oracleMap);
      // Re-add coordinate grid after style reload
      if (ovGrid) { try { ovGrid.add(); } catch (_) {} }
    });
    const ovShader = mapEl?.parentElement?.querySelector('.oracle-sat-shader');
    if (ovShader) ovShader.style.display = mode === 'satellite' ? '' : 'none';
  }

  function setZmMode(mode) {
    if (!oracleZoomMap) return;
    zmMode = mode;
    btnZmDark?.classList.toggle('active', mode === 'dark');
    btnZmSat?.classList.toggle('active',  mode !== 'dark');
    if (zmGrid) { try { zmGrid.remove(); } catch (_) {} }
    oracleZoomMap.setStyle(mode === 'dark' ? ZM_DARK_URL : SAT_URL);
    // once('idle') fires after the new style + tiles settle — mirrors setOvMode pattern
    oracleZoomMap.once('idle', () => {
      if (zmGrid) { try { zmGrid.add(); } catch (_) {} }
      // Re-apply English labels after GeoGrid layers are added (addLayer can reset overrides)
      if (zmMode !== 'dark') setLabelsEnglish(oracleZoomMap);
    });
    const zmShader = zoomMapEl?.parentElement?.querySelector('.oracle-sat-shader');
    if (zmShader) zmShader.style.display = mode === 'satellite' ? '' : 'none';
  }

  btnOvDark?.addEventListener('click', () => setOvMode('dark'));
  btnOvSat?.addEventListener('click',  () => setOvMode('satellite'));
  btnZmDark?.addEventListener('click', () => setZmMode('dark'));
  btnZmSat?.addEventListener('click',  () => setZmMode('satellite'));

  // ── Reset button ───────────────────────────────────────────────────────
  const resetBtn = container.querySelector('#btn-reset-country');
  resetBtn?.addEventListener('click', resetSelection);

  // ── Satellite shader overlays (one per map panel) ──────────────────────
  function addShader(parentEl) {
    if (!parentEl) return;
    const el = document.createElement('div');
    el.className = 'oracle-sat-shader';
    Object.assign(el.style, {
      position: 'absolute', inset: '0',
      background: 'rgba(10,12,20,0.42)',
      pointerEvents: 'none', display: 'none', zIndex: '1',
    });
    parentEl.style.position = 'relative';
    parentEl.appendChild(el);
  }
  addShader(mapEl.parentElement);
  if (zoomMapEl) {
    addShader(zoomMapEl.parentElement);
    // Zoom map starts in satellite mode — show its shader immediately
    const zmShaderInit = zoomMapEl.parentElement?.querySelector('.oracle-sat-shader');
    if (zmShaderInit) zmShaderInit.style.display = '';
  }
}

// Minimal centroid helper — average of the outer ring of the largest polygon
function turf_centroid(feature) {
  try {
    const geom = feature.geometry;
    let ring;
    if (geom.type === 'Polygon') {
      ring = geom.coordinates[0];
    } else if (geom.type === 'MultiPolygon') {
      // Pick the sub-polygon with the most vertices (largest area proxy)
      ring = geom.coordinates.reduce((a, b) => a[0].length >= b[0].length ? a : b)[0];
    } else return null;
    if (!ring?.length) return null;
    const lng = ring.reduce((s, c) => s + c[0], 0) / ring.length;
    const lat = ring.reduce((s, c) => s + c[1], 0) / ring.length;
    return [lng, lat];
  } catch { return null; }
}

// Minimal bounding box helper (avoids adding Turf.js dependency)
function turf_bbox(feature) {
  try {
    const coords = [];
    const collect = geom => {
      if (!geom) return;
      if (geom.type === 'Point') { coords.push(geom.coordinates); return; }
      if (geom.type === 'LineString') { coords.push(...geom.coordinates); return; }
      if (geom.type === 'Polygon')    { coords.push(...geom.coordinates.flat()); return; }
      if (geom.type === 'MultiPolygon') { coords.push(...geom.coordinates.flat(2)); return; }
      if (geom.type === 'GeometryCollection') { geom.geometries.forEach(collect); return; }
    };
    collect(feature.geometry);
    if (!coords.length) return null;
    const lngs = coords.map(c => c[0]);
    const lats = coords.map(c => c[1]);
    const w = Math.min(...lngs), e = Math.max(...lngs);
    const s = Math.min(...lats), n = Math.max(...lats);
    if (e - w > 350) return null; // wrap-around, skip
    return [[w, s], [e, n]];
  } catch { return null; }
}

// ── Mount / teardown ──────────────────────────────────────────

export async function mount(container) {
  // Reset module-level selection state so a fresh mount never inherits
  // a previous visit's country (fixes zoom-map showing wrong country).
  selectedISO2 = null;

  container.innerHTML = renderShell();

  // Scramble all visible module titles on mount (staggered)
  let _scrambleIdx = 0;
  container.querySelectorAll('[data-scramble]').forEach(el => {
    if (!el.closest('.hidden')) {
      const delay = _scrambleIdx++ * 120;
      setTimeout(() => scramble(el, el.dataset.scramble, { duration: 600 }), delay);
    }
  });

  // Load all 4 data sources + crime stats in parallel.
  // Prefer the prefetched cache (npm run fetch-data); fall back to live API.
  const [fbiCache, interpolCache, crimeStats] = await Promise.all([
    fetch('/api/data/fbi-wanted').then(r => r.ok ? r.json() : null).catch(() => null),
    fetch('/api/data/interpol-notices').then(r => r.ok ? r.json() : null).catch(() => null),
    getCrimeStats().catch(() => null),
  ]);

  let fbiItems, fbiTotal;
  if (fbiCache?.items?.length) {
    fbiItems = fbiCache.items.map(normaliseWanted);
    fbiTotal = fbiCache.total;
  } else {
    const liveData = await getWanted({ pageSize: 100 }).catch(() => ({ items: [], total: 0 }));
    fbiItems = (liveData.items || []).map(normaliseWanted);
    fbiTotal = liveData.total || fbiItems.length;
  }

  let redItems, yellowItems, unItems, redTotal, yellowTotal, unTotal;
  let osTotal = 0, osByNat = {};

  if (interpolCache?.notices?.length) {
    const raw   = interpolCache.notices;
    redItems    = raw.filter(n => n.noticeType === 'red').map(n => normaliseNotice(n, 'red'));
    yellowItems = raw.filter(n => n.noticeType === 'yellow').map(n => normaliseNotice(n, 'yellow'));
    unItems     = raw.filter(n => n.noticeType === 'un').map(n => normaliseNotice(n, 'un'));
  } else {
    const [redData, yellowData, unData] = await Promise.all([
      getRedNotices({ resultPerPage: 1 }).catch(() => ({ _embedded: { notices: [] }, total: 0 })),
      getYellowNotices({ resultPerPage: 1 }).catch(() => ({ _embedded: { notices: [] }, total: 0 })),
      getUNNotices({ resultPerPage: 1 }).catch(() => ({ _embedded: { notices: [] }, total: 0 })),
    ]);
    redItems    = (redData._embedded?.notices    || []).map(n => normaliseNotice(n, 'red'));
    yellowItems = (yellowData._embedded?.notices || []).map(n => normaliseNotice(n, 'yellow'));
    unItems     = (unData._embedded?.notices     || []).map(n => normaliseNotice(n, 'un'));
  }

  // Always fetch actual totals from Interpol API metadata (lightweight resultPerPage=1 calls)
  const [redCountData, yelCountData, unCountData] = await Promise.all([
    getRedNotices({ resultPerPage: 1 }).catch(() => ({ total: 0 })),
    getYellowNotices({ resultPerPage: 1 }).catch(() => ({ total: 0 })),
    getUNNotices({ resultPerPage: 1 }).catch(() => ({ total: 0 })),
  ]);
  redTotal    = redCountData.total    || redItems.length;
  yellowTotal = yelCountData.total    || yellowItems.length;
  unTotal     = unCountData.total     || unItems.length;

  // ── Initial stat counters ──
  const statFbi    = container.querySelector('#stat-fbi');
  const statRed    = container.querySelector('#stat-red');
  const statYellow = container.querySelector('#stat-yellow');
  const statUN     = container.querySelector('#stat-un');
  const statOs     = container.querySelector('#stat-os');

  if (statFbi)    countUp(statFbi,    fbiTotal,    { duration: 1500 });
  if (statRed)    countUp(statRed,    redTotal,    { duration: 1500 });
  if (statYellow) countUp(statYellow, yellowTotal, { duration: 1500 });
  let cancelStatUn = null;
  if (statUN)     cancelStatUn = countUp(statUN,   unTotal,     { duration: 1500 });

  // Fetch OpenSanctions (non-blocking — fires separately so it doesn't delay charts)
  fetch('/api/data/opensanctions')
    .then(r => r.ok ? r.json() : null)
    .catch(() => null)
    .then(osCache => {
      if (!osCache) return;
      osTotal  = osCache.total      || 0;
      osByNat  = osCache.byNationality || {};
      if (statOs) countUp(statOs, osTotal, { duration: 1500 });
    });

  // ── Fugitive + crime charts ──
  await buildFugitiveCharts(container, fbiItems, null);
  await buildCrimeCharts(container, crimeStats);

  // ── Drug section: load drug stats + UNODC regions + national prevalence, then initialise ──
  let unodcRegions = {};
  let natPrevalence = {};
  let drugStats = {};
  let traffickingStats = {};
  try {
    [unodcRegions, natPrevalence, drugStats, traffickingStats] = await Promise.all([
      getUnodcRegions(),
      getDrugPrevalenceNational(),
      getDrugStats(),
      getTraffickingStats(),
    ]);
  } catch (_) {
    try { unodcRegions     = await getUnodcRegions();     } catch (__) {}
    try { drugStats        = await getDrugStats();        } catch (__) {}
    try { traffickingStats = await getTraffickingStats(); } catch (__) {}
  }
  initDrugSection(container, drugStats, natPrevalence);
  initSvcSection(container, crimeStats);
  initCorrSection(container, crimeStats);
  initJustSection(container, crimeStats);
  initTrafSection(container, traffickingStats, unodcRegions);

  // ── Oracle map ──
  const indicatorsModule = container.querySelector('#oracle-indicators');

  async function updateIndicatorsPanel(iso2, iso3, countryName) {
    const indStatus = container.querySelector('#indicators-status');
    if (indStatus) { indStatus.textContent = 'LOADING'; indStatus.className = 'module__status pulse-cyan'; }

    const slug  = iso2 ? ISO2_TO_WF_SLUG[iso2.toUpperCase()] : 'xx';
    const wbIso = iso3 || 'WLD'; // 'WLD' maps to '1W' in the backend
    const title = indicatorsModule?.querySelector('#indicators-title');
    const _indPanelTitle = countryName ? `${countryName.toUpperCase()} — INDICATORS` : 'INDICATORS — WORLD';
    if (title) { title.dataset.scramble = _indPanelTitle; scramble(title, _indPanelTitle, { duration: 600 }); }

    if (!slug) {
      if (indStatus) { indStatus.textContent = 'NO DATA'; indStatus.className = 'module__status'; }
      const grid = container.querySelector('#indicators-grid');
      if (grid) grid.innerHTML = '<p class="text-dim">No indicator data available for this country</p>';
      return;
    }

    // Fetch worldfactbook data and cause-of-death WB data in parallel
    const [wf, codRaw] = await Promise.all([
      fetchCountryInfo(slug),
      fetchCauseOfDeath(wbIso),
    ]);

    // Parse cause-of-death response regardless of whether worldfactbook succeeded,
    // so world CoD values are cached even when the 'xx' slug returns nothing.
    const codItems = codRaw?.data || [];
    const codMap   = {};
    for (const item of codItems) {
      if (item.value != null)
        codMap[item.indicator?.id?.toLowerCase()] = { value: item.value, year: item.date };
    }
    const codInj  = codMap['sh.dth.injr.zs'];
    const codNon  = codMap['sh.dth.ncom.zs'];
    const codCom  = codMap['sh.dth.comm.zs'];
    const codSum  = [codInj?.value, codNon?.value, codCom?.value].filter(v => v != null).reduce((a, b) => a + b, 0);
    const codOtherVal = codSum > 0 ? Math.max(0, 100 - codSum) : null;
    const fmtCod  = (entry) => entry != null ? `${entry.value.toFixed(1)}%${entry.year ? ' (' + entry.year + ')' : ''}` : null;

    if (!wf) {
      // World case: cache whatever CoD data we have so country views can show world comparison.
      if (!iso2) {
        worldIndicators = {
          codInjury:  fmtCod(codInj),
          codNonComm: fmtCod(codNon),
          codComm:    fmtCod(codCom),
          codOther:   codOtherVal != null ? `${codOtherVal.toFixed(1)}%` : null,
        };
      }
      if (indStatus) { indStatus.textContent = 'UNAVAILABLE'; indStatus.className = 'module__status'; }
      const grid = container.querySelector('#indicators-grid');
      if (grid) grid.innerHTML = '<p class="text-dim">No indicator data available for this country</p>';
      return;
    }

    const indicators = {
      ...extractIndicators(wf),
      codInjury:  fmtCod(codInj),
      codNonComm: fmtCod(codNon),
      codComm:    fmtCod(codCom),
      codOther:   codOtherVal != null ? `${codOtherVal.toFixed(1)}%` : null,
    };

    // Cache world baseline for comparison column
    if (!iso2) worldIndicators = indicators;
    renderIndicatorsGrid(indicatorsModule, indicators, countryName, iso2);
  }

  // ── Intentional Homicide (World Bank) ────────────────────────

  async function renderHomicidePanel(homModule, raw, worldRaw, countryName) {
    const title  = homModule.querySelector('#homicide-title');
    const status = homModule.querySelector('#homicide-status');
    const body   = homModule.querySelector('#homicide-body');
    if (!body) return;

    const _homTitle = countryName && countryName !== 'World'
      ? `${countryName.toUpperCase()} — HOMICIDE RATE / 100K`
      : 'INTENTIONAL HOMICIDE RATE / 100K — WORLD';
    if (title) { title.dataset.scramble = _homTitle; scramble(title, _homTitle, { duration: 600 }); }

    const SERIES_META = [
      { id: 'vc.ihr.psrc.p5',    key: 'total',  label: 'TOTAL',  color: '#00dbe9' },
      { id: 'vc.ihr.psrc.ma.p5', key: 'male',   label: 'MALE',   color: '#4a9caa' },
      { id: 'vc.ihr.psrc.fe.p5', key: 'female', label: 'FEMALE', color: '#ff6b8a' },
    ];

    // Parse raw data into per-series arrays (year asc)
    const seriesData = {};
    for (const m of SERIES_META) seriesData[m.key] = [];
    for (const item of (raw?.data || [])) {
      const indId = item.indicator?.id?.toLowerCase();
      const meta  = SERIES_META.find(m => m.id === indId);
      if (!meta || item.value == null) continue;
      seriesData[meta.key].push({ year: parseInt(item.date), value: item.value });
    }
    for (const m of SERIES_META) seriesData[m.key].sort((a, b) => a.year - b.year);

    const hasData = SERIES_META.some(m => seriesData[m.key].length > 0);
    if (!hasData) {
      if (status) { status.textContent = 'NO DATA'; status.className = 'module__status'; }
      body.innerHTML = '<p class="text-dim" style="font-size:10px;text-transform:uppercase;letter-spacing:.06em">No homicide data available for this selection</p>';
      return;
    }
    if (status) { status.textContent = 'LOADED'; status.className = 'module__status'; }

    // Parse world series for comparison column
    const worldSeries = {};
    if (worldRaw) {
      for (const m of SERIES_META) worldSeries[m.key] = [];
      for (const item of (worldRaw?.data || [])) {
        const indId = item.indicator?.id?.toLowerCase();
        const meta  = SERIES_META.find(m => m.id === indId);
        if (!meta || item.value == null) continue;
        worldSeries[meta.key].push({ year: parseInt(item.date), value: item.value });
      }
      for (const m of SERIES_META) worldSeries[m.key].sort((a, b) => a.year - b.year);
    }

    function computeStats(dataPoints) {
      const vals = dataPoints.map(d => d.value).filter(v => v != null);
      if (!vals.length) return null;
      const last   = dataPoints[dataPoints.length - 1];
      const n      = vals.length;
      const avg    = vals.reduce((a, b) => a + b, 0) / n;
      const sorted = [...vals].sort((a, b) => a - b);
      const median = n % 2 === 0 ? (sorted[n/2-1] + sorted[n/2]) / 2 : sorted[Math.floor(n/2)];
      const std    = Math.sqrt(vals.reduce((a, b) => a + (b - avg) ** 2, 0) / n);
      return { recent: last?.value, recentYear: last?.year, avg, median, std };
    }

    const activeKeys = new Set(['total', 'male', 'female']);

    body.innerHTML = `
      <div style="display:flex;gap:6px;margin-bottom:12px">
        ${SERIES_META.map(m => `
          <button class="hom-toggle" data-key="${m.key}"
            style="font-size:9px;letter-spacing:.08em;padding:3px 10px;background:transparent;border:1px solid ${m.color};color:${m.color};border-radius:3px;cursor:pointer;font-family:'Courier New',monospace;opacity:1">
            ${m.label}
          </button>`).join('')}
      </div>
      <div id="homicide-chart-mount" style="min-height:240px"></div>
      <div id="homicide-stats" style="margin-top:16px"></div>`;

    const chartMount = body.querySelector('#homicide-chart-mount');
    const statsEl    = body.querySelector('#homicide-stats');

    function renderStats() {
      const fmt  = v => v != null ? fmtSmart(v, 2) : '—';
      const rows = SERIES_META.map(m => {
        const s = computeStats(seriesData[m.key]);
        const w = worldRaw ? computeStats(worldSeries[m.key] || []) : null;
        if (!s) return '';
        return `
          <tr>
            <td style="color:${m.color};font-size:10px;font-weight:600;padding:4px 8px;white-space:nowrap;font-family:'Courier New',monospace">${m.label}</td>
            <td style="font-size:11px;font-weight:600;text-align:left;padding:4px 8px;font-family:'Courier New',monospace">${fmt(s.recent)}<span style="font-size:9px;color:#6b7a99;margin-left:3px">${s.recentYear || ''}</span></td>
            <td style="font-size:11px;font-weight:600;text-align:left;padding:4px 8px;font-family:'Courier New',monospace">${fmt(s.avg)}</td>
            <td style="font-size:11px;font-weight:600;text-align:left;padding:4px 8px;font-family:'Courier New',monospace">${fmt(s.median)}</td>
            <td style="font-size:11px;font-weight:600;text-align:left;padding:4px 8px;font-family:'Courier New',monospace">${fmt(s.std)}</td>
            ${worldRaw ? `<td style="font-size:11px;font-weight:600;text-align:left;padding:4px 8px;color:#4a9caa;font-family:'Courier New',monospace">${w ? fmt(w.recent) : '—'}</td>` : ''}
          </tr>`;
      }).join('');

      statsEl.innerHTML = `
        <table style="width:100%;border-collapse:collapse">
          <thead>
            <tr style="border-bottom:1px solid #1e2a3a">
              <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">SERIES</th>
              <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">LATEST</th>
              <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">AVG</th>
              <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">MEDIAN</th>
              <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">STD DEV</th>
              ${worldRaw ? '<th style="font-size:9px;color:#4a9caa;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:\'Courier New\',monospace">WORLD</th>' : ''}
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
        <p style="font-size:9px;color:#00dbe9;margin-top:6px;font-family:'Courier New',monospace">Values: intentional homicides per 100,000 population. Source: World Bank (VC.IHR.PSRC.P5).</p>`;
    }

    async function renderChart() {
      const activeSeries = SERIES_META
        .filter(m => activeKeys.has(m.key) && seriesData[m.key].length > 0)
        .map(m => ({ label: m.label, data: seriesData[m.key], color: m.color }));
      if (!activeSeries.length) {
        chartMount.innerHTML = '<p class="text-dim" style="font-size:10px">Select at least one series</p>';
        return;
      }
      await drawLine(chartMount, activeSeries, { yLabel: 'per 100k', curve: 'linear' });
    }

    body.querySelectorAll('.hom-toggle').forEach(btn => {
      btn.addEventListener('click', async () => {
        const key = btn.dataset.key;
        if (activeKeys.has(key)) {
          activeKeys.delete(key);
          btn.style.opacity = '0.35';
        } else {
          activeKeys.add(key);
          btn.style.opacity = '1';
        }
        await renderChart();
      });
    });

    await renderChart();
    renderStats();
  }

  async function updateHomicidePanel(iso2, iso3, countryName) {
    const homModule = container.querySelector('#oracle-homicide');
    if (!homModule) return;
    const status = homModule.querySelector('#homicide-status');
    if (status) { status.textContent = 'LOADING'; status.className = 'module__status pulse-cyan'; }
    const wbIso = iso3 || 'WLD';
    const raw = await fetchHomicide(wbIso);
    if (!iso2) worldHomicideData = raw;
    await renderHomicidePanel(homModule, raw, !iso2 ? null : worldHomicideData, countryName || 'World');
  }

  // ── Security Situation (HDX HAPI) ────────────────────────────

  async function renderSecurityPanel(nationalRiskData, conflictData, countryName, wbData, iso2) {
    const secModule = container.querySelector('#oracle-security');
    if (!secModule) return;
    const title  = secModule.querySelector('#security-title');
    const status = secModule.querySelector('#security-status');
    const body   = secModule.querySelector('#security-body');
    if (!body) return;

    const _secTitle = countryName
      ? `${countryName.toUpperCase()} — SECURITY SITUATION`
      : 'SECURITY SITUATION';
    if (title) { title.dataset.scramble = _secTitle; scramble(title, _secTitle, { duration: 600 }); }

    // ── Score bar helper ──────────────────────────────────────
    const scoreColor = v => v >= 70 ? '#4caf50' : v >= 40 ? '#ffc107' : '#f44336';
    const scoreBar   = (v, year) => {
      if (v == null || isNaN(v)) return '<p class="text-dim" style="font-size:10px;text-transform:uppercase">NO DATA</p>';
      const pct = Math.min(Math.max(v, 0), 100);
      const clr = scoreColor(pct);
      return `
        <div style="margin-bottom:2px;font-size:12px;color:${clr}">${pct.toFixed(1)}<span style="font-size:9px;color:#6b7a99;margin-left:2px">/ 100${year ? ' &nbsp;·&nbsp; ' + year : ''}</span></div>
        <div style="background:#1a2035;border-radius:2px;height:6px;overflow:hidden">
          <div style="background:${clr};width:${pct}%;height:100%;border-radius:2px"></div>
        </div>`;
    };

    // ── Fragility banner ──────────────────────────────────────
    let fragilityHtml = '';
    const fragStatus = iso2 ? FRAGILITY_MAP[iso2.toUpperCase()] : null;
    if (fragStatus) {
      const isConflict = fragStatus === 'CONFLICT';
      const bgColor    = isConflict ? 'rgba(244,67,54,0.15)' : 'rgba(255,193,7,0.12)';
      const bdColor    = isConflict ? '#f44336' : '#ffc107';
      const label      = isConflict ? 'CONFLICT-AFFECTED STATE' : 'FRAGILE STATE';
      fragilityHtml = `
        <div style="border:1px solid ${bdColor};background:${bgColor};border-radius:4px;padding:var(--space-2) var(--space-3);margin-bottom:var(--space-4)">
          <span style="font-size:9px;font-family:'Courier New',monospace;font-weight:600;letter-spacing:.08em;color:white">${label}</span>
          <span style="font-size:9px;color:#6b7a99;margin-left:6px">WORLD BANK CLASSIFICATION</span>
        </div>`;
    }

    // ── GCI + LSG scores ──────────────────────────────────────
    let scoresHtml = '';
    const gci = wbData?.gci;
    const lsg = wbData?.lsg;
    if (gci || lsg) {
      scoresHtml = `
        <div class="security-section">
          <div class="sec-scores-grid" style="display:grid;grid-template-columns:1fr 1fr;gap:var(--space-4)">
            <div>
              <p class="uppercase-label text-muted" style="font-size:9px;margin-bottom:var(--space-2)">GLOBAL CYBERSECURITY INDEX</p>
              ${scoreBar(gci?.score, gci?.year)}
            </div>
            <div>
              <p class="uppercase-label text-muted" style="font-size:9px;margin-bottom:var(--space-2)">LIFE &amp; SECURITY GUARANTEE</p>
              ${scoreBar(lsg?.score, lsg?.year)}
            </div>
          </div>
        </div>`;
    }

    const RISK_LABEL = { 1:'VERY LOW', 2:'LOW', 3:'MEDIUM', 4:'HIGH', 5:'VERY HIGH' };
    const RISK_COLOR = { 1:'#4caf50', 2:'#8bc34a', 3:'#ffc107', 4:'#ff9800', 5:'#f44336' };

    // ── National risk ─────────────────────────────────────────
    let riskHtml = '';
    const nr = nationalRiskData?.data?.[0];
    if (nr) {
      const fmt1 = v => (v != null ? Number(v).toFixed(1) : '—');
      if (nr._global) {
        // ── Global averages mode ────────────────────────────
        riskHtml = `
          <div class="security-section">
            <p class="security-section__label" style="font-size:9px;margin-bottom:var(--space-3)">NATIONAL RISK INDEX &nbsp;·&nbsp; GLOBAL AVERAGE (${nr.count} COUNTRIES) &nbsp;·&nbsp; HDX HAPI</p>
            <div class="security-risk-grid">
              <div class="security-stat">
                <span class="uppercase-label text-muted" style="font-size:9px">OVERALL RISK (AVG)</span>
                <span class="data-value" style="font-size:20px">${fmt1(nr.overall_risk)}<span style="font-size:10px;color:#6b7a99">&thinsp;/10</span></span>
              </div>
              <div class="security-stat">
                <span class="uppercase-label text-muted" style="font-size:9px">HAZARD &amp; EXPOSURE (AVG)</span>
                <span class="data-value" style="font-size:16px">${fmt1(nr.hazard_exposure_risk)}<span style="font-size:10px;color:#6b7a99">&thinsp;/10</span></span>
              </div>
              <div class="security-stat">
                <span class="uppercase-label text-muted" style="font-size:9px">VULNERABILITY (AVG)</span>
                <span class="data-value" style="font-size:16px">${fmt1(nr.vulnerability_risk)}<span style="font-size:10px;color:#6b7a99">&thinsp;/10</span></span>
              </div>
              <div class="security-stat">
                <span class="uppercase-label text-muted" style="font-size:9px">COPING CAPACITY (AVG)</span>
                <span class="data-value" style="font-size:16px">${fmt1(nr.coping_capacity_risk)}<span style="font-size:10px;color:#6b7a99">&thinsp;/10</span></span>
              </div>
              <div class="security-stat">
                <span class="uppercase-label text-muted" style="font-size:9px">MISSING INDICATORS (AVG)</span>
                <span class="data-value" style="font-size:16px">${nr.meta_missing_indicators_pct != null ? (nr.meta_missing_indicators_pct * 100).toFixed(1) + '%' : '—'}</span>
              </div>
              <div class="security-stat">
                <span class="uppercase-label text-muted" style="font-size:9px">DATA RECENCY (AVG)</span>
                <span class="data-value" style="font-size:16px">${nr.meta_avg_recentness_years != null ? Number(nr.meta_avg_recentness_years).toFixed(2) + ' YR' : '—'}</span>
              </div>
            </div>
          </div>`;
      } else {
        // ── Country-specific mode ───────────────────────────
        const clsNum = parseInt(nr.risk_class, 10);
        const clrStr = RISK_COLOR[clsNum] || '#888';
        const lblStr = RISK_LABEL[clsNum] || String(nr.risk_class);
        const pStart = nr.reference_period_start ? nr.reference_period_start.slice(0, 7) : '—';
        const pEnd   = nr.reference_period_end   ? nr.reference_period_end.slice(0, 7)   : '—';
        riskHtml = `
          <div class="security-section">
            <p class="security-section__label" style="font-size:9px;margin-bottom:var(--space-3)">NATIONAL RISK INDEX &nbsp;·&nbsp; ${pStart} — ${pEnd}</p>
            <div class="security-risk-grid">
              <div class="security-stat">
                <span class="uppercase-label text-muted" style="font-size:9px">RISK CLASS</span>
                <span class="data-value" style="font-size:20px;color:${clrStr}">${escapeHtml(String(nr.risk_class ?? '—'))}</span>
                <span style="font-size:9px;color:${clrStr}">${lblStr}</span>
              </div>
              <div class="security-stat">
                <span class="uppercase-label text-muted" style="font-size:9px">GLOBAL RANK</span>
                <span class="data-value" style="font-size:20px">#${escapeHtml(String(nr.global_rank ?? '—'))}</span>
              </div>
              <div class="security-stat">
                <span class="uppercase-label text-muted" style="font-size:9px">OVERALL RISK</span>
                <span class="data-value" style="font-size:20px">${escapeHtml(String(nr.overall_risk ?? '—'))}<span style="font-size:10px;color:#6b7a99">&thinsp;/10</span></span>
              </div>
              <div class="security-stat">
                <span class="uppercase-label text-muted" style="font-size:9px">HAZARD &amp; EXPOSURE</span>
                <span class="data-value" style="font-size:16px">${escapeHtml(String(nr.hazard_exposure_risk ?? '—'))}<span style="font-size:10px;color:#6b7a99">&thinsp;/10</span></span>
              </div>
              <div class="security-stat">
                <span class="uppercase-label text-muted" style="font-size:9px">VULNERABILITY</span>
                <span class="data-value" style="font-size:16px">${escapeHtml(String(nr.vulnerability_risk ?? '—'))}<span style="font-size:10px;color:#6b7a99">&thinsp;/10</span></span>
              </div>
              <div class="security-stat">
                <span class="uppercase-label text-muted" style="font-size:9px">COPING CAPACITY</span>
                <span class="data-value" style="font-size:16px">${escapeHtml(String(nr.coping_capacity_risk ?? '—'))}<span style="font-size:10px;color:#6b7a99">&thinsp;/10</span></span>
              </div>
              <div class="security-stat">
                <span class="uppercase-label text-muted" style="font-size:9px">MISSING INDICATORS</span>
                <span class="data-value" style="font-size:16px">${nr.meta_missing_indicators_pct != null ? (nr.meta_missing_indicators_pct * 100).toFixed(1) + '%' : '—'}</span>
              </div>
              <div class="security-stat">
                <span class="uppercase-label text-muted" style="font-size:9px">DATA RECENCY</span>
                <span class="data-value" style="font-size:16px">${nr.meta_avg_recentness_years != null ? nr.meta_avg_recentness_years.toFixed(2) + ' YR' : '—'}</span>
              </div>
            </div>
          </div>`;
      }
    } else {
      riskHtml = `<div class="security-section"><p class="text-dim" style="font-size:10px;text-transform:uppercase">NO NATIONAL RISK DATA AVAILABLE</p></div>`;
    }

    // ── Conflict events ───────────────────────────────────────
    let conflictHtml = '';
    const rows   = conflictData?.data   || [];
    const period = conflictData?._period;
    const periodLabel = period ? `${period.startDate} — ${period.endDate}` : '';

    if (rows.length > 0) {
      const TYPE_LABEL = {
        civilian_targeting: 'CIVILIAN TARGETING',
        demonstration:      'DEMONSTRATIONS',
        political_violence: 'POLITICAL VIOLENCE',
      };
      const totals = {};
      for (const r of rows) {
        const et = r.event_type;
        if (!totals[et]) totals[et] = { events: 0, fatalities: 0 };
        totals[et].events     += r.events     ?? 0;
        totals[et].fatalities += r.fatalities ?? 0;
      }
      let totalEvents = 0, totalFatalities = 0, tableRows = '';
      for (const [type, label] of Object.entries(TYPE_LABEL)) {
        const t = totals[type] || { events: 0, fatalities: 0 };
        totalEvents     += t.events;
        totalFatalities += t.fatalities;
        tableRows += `<tr><td>${label}</td><td class="security-table-num">${t.events.toLocaleString('en-US')}</td><td class="security-table-num">${t.fatalities.toLocaleString('en-US')}</td></tr>`;
      }
      conflictHtml = `
        <div class="security-section">
          <p class="security-section__label" style="font-size:9px;margin-bottom:var(--space-3)">CONFLICT EVENTS${periodLabel ? ' &nbsp;·&nbsp; ' + periodLabel : ''}</p>
          <table class="security-table">
            <thead><tr><th>EVENT TYPE</th><th class="security-table-num">EVENTS</th><th class="security-table-num">FATALITIES</th></tr></thead>
            <tbody>
              ${tableRows}
              <tr class="security-table-total"><td>TOTAL</td><td class="security-table-num">${totalEvents.toLocaleString('en-US')}</td><td class="security-table-num">${totalFatalities.toLocaleString('en-US')}</td></tr>
            </tbody>
          </table>
        </div>`;
    } else {
      conflictHtml = `<div class="security-section"><p class="text-dim" style="font-size:10px;text-transform:uppercase">NO CONFLICT EVENT DATA AVAILABLE</p></div>`;
    }

    // ── Military spending ─────────────────────────────────────
    const MIL_LABEL = {
      'MS.MIL.XPND.GD.ZS': 'EXPENDITURE (% GDP)',
      'MS.MIL.XPND.ZS':    'EXPENDITURE (% GOVT BUDGET)',
      'MS.MIL.XPND.CD':    'EXPENDITURE (CURRENT USD)',
      'MS.MIL.XPRT.KD':    'ARMS EXPORTS (CONST USD)',
      'MS.MIL.MPRT.KD':    'ARMS IMPORTS (CONST USD)',
    };
    const milItems = (wbData?.military || []).filter(d => d.value != null);
    let militaryHtml = '';
    if (milItems.length > 0) {
      const milRows = milItems.map(d => {
        const id  = (d.indicator?.id || '').toUpperCase();
        const lbl = MIL_LABEL[id] || escapeHtml(d.indicator?.value || id);
        const val = typeof d.value === 'number'
          ? d.value.toLocaleString('en-US', { maximumFractionDigits: 2 })
          : escapeHtml(String(d.value));
        return `<tr><td>${lbl}</td><td class="security-table-num">${val}</td><td class="security-table-num" style="color:#6b7a99">${escapeHtml(String(d.date || '—'))}</td></tr>`;
      }).join('');
      militaryHtml = `
        <div class="security-section">
          <p class="security-section__label" style="font-size:9px;margin-bottom:var(--space-3)">MILITARY EXPENDITURE &nbsp;·&nbsp; WORLD BANK</p>
          <table class="security-table">
            <thead><tr><th>INDICATOR</th><th class="security-table-num">VALUE</th><th class="security-table-num">YEAR</th></tr></thead>
            <tbody>${milRows}</tbody>
          </table>
        </div>`;
    }

    // ── Battle deaths (chart rendered after innerHTML) ─────────
    // null in the WB response means 0 — include as 0 but only show the
    // chart when at least one year has an actual (non-null) value.
    const bdRaw = (wbData?.battleDeaths || [])
      .map(d => ({ year: parseInt(d.date, 10), value: d.value }))
      .filter(d => !isNaN(d.year))
      .sort((a, b) => a.year - b.year);
    const hasBattleDeaths = bdRaw.some(d => d.value != null && d.value > 0);
    const bdData = bdRaw.map(d => ({ year: d.year, value: d.value ?? 0 }));
    const battleDeathsHtml = hasBattleDeaths
      ? `<div class="security-section">
           <p class="security-section__label" style="font-size:9px;margin-bottom:var(--space-3)">BATTLE DEATHS &nbsp;·&nbsp; WORLD BANK / UCDP (1996–2026)</p>
           <div class="chart-body" id="security-battle-deaths-chart"></div>
         </div>`
      : '';

    // ── Section headers ───────────────────────────────────────
    const HDR_STYLE = 'font-size:9px;margin-bottom:var(--space-2);padding-top:var(--space-3);border-top:1px solid #1e2a3a;letter-spacing:.1em;text-align:center;color:#4a9caa';
    const HAPI_HDR = `<p class="security-section__label" style="${HDR_STYLE}">— HUMANITARIAN INDICATORS —</p>`;
    const MIL_HDR  = `<p class="security-section__label" style="${HDR_STYLE}">— MILITARY CONFLICT —</p>`;

    const hasHapi    = !!(nr || rows.length > 0);
    const hasMilData = !!(milItems.length > 0 || hasBattleDeaths);

    if (status) {
      status.textContent = (nr || rows.length > 0 || gci || lsg || milItems.length > 0) ? 'LOADED' : 'NO DATA';
      status.className   = 'module__status';
    }

    body.innerHTML = `<div class="security-panels">
      ${fragilityHtml}
      ${scoresHtml}
      ${hasHapi ? HAPI_HDR : ''}
      ${riskHtml}
      ${conflictHtml}
      ${hasMilData ? MIL_HDR : ''}
      ${militaryHtml}
      ${battleDeathsHtml}
    </div>`;

    // Async: render battle deaths line chart into its placeholder
    if (hasBattleDeaths) {
      const chartEl = body.querySelector('#security-battle-deaths-chart');
      if (chartEl) {
        await drawLine(chartEl, [{ label: 'Battle Deaths', data: bdData }], { yLabel: 'deaths', curve: 'linear' });
      }
    }
  }

  async function updateSecurityPanel(iso2, iso3, countryName) {
    const secModule = container.querySelector('#oracle-security');
    if (!secModule) return;
    const title  = secModule.querySelector('#security-title');
    const status = secModule.querySelector('#security-status');
    const body   = secModule.querySelector('#security-body');

    const _secTitle2 = countryName
      ? `${countryName.toUpperCase()} — SECURITY SITUATION`
      : 'SECURITY SITUATION';
    if (title) { title.dataset.scramble = _secTitle2; scramble(title, _secTitle2, { duration: 600 }); }

    if (status) { status.textContent = 'LOADING'; status.className = 'module__status pulse-cyan'; }

    // World / default view: use 'WLD' for WB, compute HAPI global averages
    const isWorld = !iso3;
    const wbIso3  = isWorld ? 'WLD' : iso3;

    const [nationalRiskData, conflictData, wbData] = await Promise.all([
      isWorld ? fetchHapiGlobalAverages() : fetchHapiNationalRisk(iso3),
      isWorld ? Promise.resolve({ data: [], _period: null }) : fetchHapiConflictEvents(iso3),
      fetchWorldBankSecurity(wbIso3),
    ]);
    await renderSecurityPanel(nationalRiskData, conflictData, countryName || 'World', wbData, iso2);
  }

  // ── Most Wanted Intelligence panel update (on country select) ──

  async function updateMwiPanel(iso2, countryName) {
    const statFbi    = container.querySelector('#stat-fbi');
    const statRed    = container.querySelector('#stat-red');
    const statYellow = container.querySelector('#stat-yellow');
    const statUN     = container.querySelector('#stat-un');
    const statOs     = container.querySelector('#stat-os');
    const statOsSub  = container.querySelector('#stat-os-sub');
    const statFbiSub = container.querySelector('#stat-fbi-sub');
    const statRedSub = container.querySelector('#stat-red-sub');
    const statYelSub = container.querySelector('#stat-yellow-sub');

    if (iso2) {
      const natCode = iso2.toUpperCase();
      // Fetch country-specific Interpol counts via lightweight API calls
      const [redData, yelData] = await Promise.all([
        getRedNotices({ nationality: natCode, resultPerPage: 1 }).catch(() => ({ total: 0 })),
        getYellowNotices({ nationality: natCode, resultPerPage: 1 }).catch(() => ({ total: 0 })),
      ]);
      const countryRed    = redData.total    || 0;
      const countryYellow = yelData.total    || 0;
      // FBI: filter using nationality→ISO2 mapping + possible_countries fallback
      const label = (countryName || '').toLowerCase();
      const fbCountry = fbiItems.filter(item =>
        (item.countries || []).some(c => c.toLowerCase() === label) ||
        fbiNatAllIso2(item.nationality).includes(natCode)
      ).length;
      if (statFbi)    countUp(statFbi,    fbCountry,     { duration: 800 });
      if (statRed)    countUp(statRed,    countryRed,    { duration: 800 });
      if (statYellow) countUp(statYellow, countryYellow, { duration: 800 });
      // UN Sanctions has no nationality filter — show N/A
      if (statUN) { if (cancelStatUn) { cancelStatUn(); cancelStatUn = null; } statUN.textContent = 'N/A'; }
      // OpenSanctions: by nationality (ISO2 → uppercase)
      const osCountry = osByNat[natCode] || 0;
      if (statOs) countUp(statOs, osCountry, { duration: 800 });
      if (statFbiSub) statFbiSub.textContent = 'FBI — ' + (countryName || '').toUpperCase();
      if (statRedSub) statRedSub.textContent = 'INTERPOL — ' + (countryName || '').toUpperCase();
      if (statYelSub) statYelSub.textContent = 'INTERPOL — ' + (countryName || '').toUpperCase();
      if (statOsSub)  statOsSub.textContent  = 'WARRANTS — ' + (countryName || '').toUpperCase();
    } else {
      // Reset to global totals
      if (statFbi)    countUp(statFbi,    fbiTotal,    { duration: 800 });
      if (statRed)    countUp(statRed,    redTotal,    { duration: 800 });
      if (statYellow) countUp(statYellow, yellowTotal, { duration: 800 });
      if (statUN)     cancelStatUn = countUp(statUN, unTotal,     { duration: 800 });
      if (statOs)     countUp(statOs,     osTotal,     { duration: 800 });
      if (statFbiSub) statFbiSub.textContent = 'ACTIVE MOST WANTED';
      if (statRedSub) statRedSub.textContent = 'INTERPOL WANTED';
      if (statYelSub) statYelSub.textContent = 'MISSING PERSONS';
      if (statOsSub)  statOsSub.textContent  = 'WARRANTS & CRIMINALS';
    }
    // Rebuild charts for the selected context
    await buildFugitiveCharts(container, fbiItems, iso2 || null, countryName || null);
  }

  // Load world indicators and security panel immediately
  updateIndicatorsPanel(null, null, null);
  updateSecurityPanel(null, null, 'World');
  updateHomicidePanel(null, null, null);

  // Init map (async, fire and forget — it handles its own load events)
  initOracleMap(container, (iso2, name) => {
    const iso3 = ISO2_TO_ISO3[iso2?.toUpperCase()] || null;
    updateIndicatorsPanel(iso2, iso3, name);
    updateSecurityPanel(iso2, iso3, name);
    updateHomicidePanel(iso2, iso3, name);
    updateMwiPanel(iso2 || null, name || null);
    const unodcInfo = iso3 ? (unodcRegions[iso3] || null) : null;
    updateDrugSection(iso2, iso3, name, unodcInfo);
    updateSvcSection(iso2, iso3, name);
    updateCorrSection(iso2, iso3, name);
    updateJustSection(iso2, iso3, name);
    updateTrafSection(iso2, iso3, name);
  });

  function toggleCollapsibleAnimated(body, expand) {
    if (!body) return;

    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (prefersReducedMotion) {
      body.classList.toggle('hidden', !expand);
      return;
    }

    body.classList.add('is-animating');
    body.style.overflow = 'hidden';
    body.style.display = 'flex';

    if (expand) {
      body.classList.remove('hidden');
      body.style.maxHeight = '0px';
      body.style.opacity = '0';
      body.style.transform = 'translateY(-4px)';
      void body.offsetHeight;
      body.style.transition = 'max-height 220ms ease, opacity 160ms ease, transform 180ms ease';
      body.style.maxHeight = `${body.scrollHeight}px`;
      body.style.opacity = '1';
      body.style.transform = 'translateY(0)';

      const onEnd = () => {
        body.style.transition = '';
        body.style.maxHeight = '';
        body.style.opacity = '';
        body.style.transform = '';
        body.style.overflow = '';
        body.style.display = '';
        body.classList.remove('is-animating');
      };
      body.addEventListener('transitionend', onEnd, { once: true });
      return;
    }

    body.style.maxHeight = `${body.scrollHeight}px`;
    body.style.opacity = '1';
    body.style.transform = 'translateY(0)';
    void body.offsetHeight;
    body.style.transition = 'max-height 220ms ease, opacity 140ms ease, transform 160ms ease';
    body.style.maxHeight = '0px';
    body.style.opacity = '0';
    body.style.transform = 'translateY(-4px)';

    const onEnd = () => {
      body.classList.add('hidden');
      body.style.transition = '';
      body.style.maxHeight = '';
      body.style.opacity = '';
      body.style.transform = '';
      body.style.overflow = '';
      body.style.display = '';
      body.classList.remove('is-animating');
    };
    body.addEventListener('transitionend', onEnd, { once: true });
  }

  // ── Collapsible section toggle ──
  container.querySelectorAll('.collapsible-header').forEach(header => {
    header.addEventListener('click', () => {
      const expanded = header.getAttribute('aria-expanded') === 'true';
      const bodyId   = header.id.replace('collapse-', 'body-');
      const body     = container.querySelector(`#${bodyId}`);
      if (body) toggleCollapsibleAnimated(body, !expanded);
      header.setAttribute('aria-expanded', expanded ? 'false' : 'true');
      const titleSpan = header.querySelector('.oracle-section__title');
      if (titleSpan) {
        titleSpan.textContent = titleSpan.textContent.startsWith('<<')
          ? titleSpan.textContent.replace('<<', '>>')
          : titleSpan.textContent.replace('>>', '<<');
      }
      // Scramble the module title inside when opening
      if (!expanded && body) {
        const moduleTitle = body.querySelector('[data-scramble]');
        if (moduleTitle) scramble(moduleTitle, moduleTitle.dataset.scramble, { duration: 600 });
      }
    });
  });

  // ── Status to done ──
  const statusEl = container.querySelector('#oracle-status');
  if (statusEl) { statusEl.textContent = 'ACTIVE'; statusEl.className = 'module__status pulse-cyan'; }

  // Return teardown: destroy both Oracle maps to free WebGL contexts
  return () => {
    dotMarkers.clear();
    if (ovGrid)        { try { ovGrid.remove();        } catch (_) {} ovGrid        = null; }
    if (zmGrid)        { try { zmGrid.remove();        } catch (_) {} zmGrid        = null; }
    if (oracleMap)     { try { oracleMap.remove(); }     catch (_) {} oracleMap     = null; }
    if (oracleZoomMap) { try { oracleZoomMap.remove(); } catch (_) {} oracleZoomMap = null; }
  };
}

export const mountOracle = mount;
export default { mount };
