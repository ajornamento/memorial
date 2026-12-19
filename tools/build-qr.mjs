// 첫 화면의 "QR코드로 공유"에 쓰는 그림을 만든다.  실행: node tools/build-qr.mjs
import QRCode from 'qrcode';
import { writeFileSync } from 'node:fs';

const URL_TO_SHARE = 'https://ajornamento.github.io/memorial/';
const svg = await QRCode.toString(URL_TO_SHARE, { type: 'svg', margin: 4, errorCorrectionLevel: 'M' });
writeFileSync(new URL('../img/qr.svg', import.meta.url), svg);
console.log('img/qr.svg', URL_TO_SHARE);
