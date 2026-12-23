import type {GoogleCloudTtsVoice} from '../providers/google-cloud-tts';

export type TtsDemoSampleId='elementary'|'senior';
export type TtsDemoVoiceId='chirp3-kore'|'chirp3-puck'|'chirp3-aoede'|'neural2-f'|'gemini-kore';

export type TtsDemoSample={
 id:TtsDemoSampleId;
 label:string;
 cefr:string;
 headline:string;
 paragraphs:readonly string[];
};

export type TtsDemoVoice={
 id:TtsDemoVoiceId;
 provider:'google-cloud'|'gemini';
 label:string;
 subtitle:string;
 tierNote:string;
 cloudVoice?:GoogleCloudTtsVoice;
 geminiVoice?:'Kore'|'Puck';
 elementaryRate:number;
 seniorRate:number;
};

export const TTS_DEMO_SAMPLES:readonly TtsDemoSample[]=[
 {
  id:'elementary',
  label:'國小版試聽（約 55 字）',
  cefr:'A1',
  headline:'NASA Shows New Space Pictures',
  paragraphs:[
   'NASA shared amazing new pictures of the universe this week. These images come from a powerful new telescope called the Nancy Grace Roman space telescope.',
   'Supercomputers joined many small shots together. This made huge pictures that show deep space in very clear detail for everyone to see.',
  ],
 },
 {
  id:'senior',
  label:'高中版試聽（約 105 字）',
  cefr:'B1',
  headline:'NASA Unveils Ultra-Wide Panoramas From New Space Telescope',
  paragraphs:[
   'NASA has released a remarkable series of high-resolution panoramic images of the cosmos captured by the Nancy Grace Roman space telescope. Powerful supercomputers stitched thousands of individual exposures together, revealing sweeping star fields and distant galaxies in crisp detail.',
   'Astronomers noted that the new observatory captures a field of view at least one hundred times larger than the older Hubble space telescope, which was deployed in 1990. Researchers expect these wide cosmic surveys to help unlock fresh clues about dark energy and planets orbiting faraway stars.',
  ],
 },
];

export const TTS_DEMO_VOICES:readonly TtsDemoVoice[]=[
 {
  id:'chirp3-kore',
  provider:'google-cloud',
  label:'Google Cloud · Chirp 3 HD (Kore 女聲)',
  subtitle:'與目前 Gemini 同款 Kore 聲線 · 壓縮 MP3 · 支援語速調整',
  tierNote:'每月 100 萬字元免費（本站用 20% → US$0/月）',
  cloudVoice:'en-US-Chirp3-HD-Kore',
  elementaryRate:0.9,
  seniorRate:1.0,
 },
 {
  id:'chirp3-puck',
  provider:'google-cloud',
  label:'Google Cloud · Chirp 3 HD (Puck 男聲)',
  subtitle:'與目前 Gemini 高中版同款 Puck 聲線 · 壓縮 MP3 · 廣播主播感',
  tierNote:'每月 100 萬字元免費（本站用 20% → US$0/月）',
  cloudVoice:'en-US-Chirp3-HD-Puck',
  elementaryRate:0.92,
  seniorRate:1.0,
 },
 {
  id:'chirp3-aoede',
  provider:'google-cloud',
  label:'Google Cloud · Chirp 3 HD (Aoede 溫柔女聲)',
  subtitle:'語氣更柔和自然 · 壓縮 MP3 · 適合親子／國小共讀',
  tierNote:'每月 100 萬字元免費（本站用 20% → US$0/月）',
  cloudVoice:'en-US-Chirp3-HD-Aoede',
  elementaryRate:0.9,
  seniorRate:1.0,
 },
 {
  id:'neural2-f',
  provider:'google-cloud',
  label:'Google Cloud · Neural2-F (經典女聲)',
  subtitle:'傳統高穩神經語音 · 壓縮 MP3 · 發音字正腔圓',
  tierNote:'每月 100 萬字元免費（本站用 20% → US$0/月）',
  cloudVoice:'en-US-Neural2-F',
  elementaryRate:0.9,
  seniorRate:1.0,
 },
 {
  id:'gemini-kore',
  provider:'gemini',
  label:'對照組：Gemini 3.8 Flash-Lite (Kore)',
  subtitle:'目前網站線上使用的付費版本 · 未壓縮 WAV（檔案較大）',
  tierNote:'Flex 5 折 NT$29～57/月 · Standard NT$57～114/月',
  geminiVoice:'Kore',
  elementaryRate:1.0,
  seniorRate:1.0,
 },
];

export function ttsDemoSampleText(sample:TtsDemoSample){
 return `${sample.headline}.\n\n${sample.paragraphs.join('\n\n')}`;
}
