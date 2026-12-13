import { useEffect, useMemo, useRef, useState } from 'react';
import { CHARACTERS, Cat, CharacterDef, Item, Look, RARITY_STYLE, characterById, charVisualsOf, itemById, itemsOf, modsText, resolveCharLook } from '../game/data';
import { LobbyScene, LobbyFocus } from '../game/lobbyScene';
import { itemUnlockMet, syncUnlocks, unlockText } from '../game/progression';
import { SaveData, updateSave, useSave } from '../game/save';
import { Btn, Coin, Header, Icon, IconName, Panel, RarityBadge, sfx } from './common';

// Focus presets per category (CONTRACT §10).
const FOCUS: Record<Cat, LobbyFocus> = {
  ski: 'skis', skiColor: 'skis', skiDesign: 'skis',
  jacket: 'body', pants: 'body',
  helmet: 'head', headwear: 'head', hair: 'head', goggles: 'head', glasses: 'head', faceAcc: 'head',
  gloves: 'hands', boots: 'hands',
  back: 'all', special: 'all',
};
const hexc = (n: number) => '#' + n.toString(16).padStart(6, '0');
const SKIN = '#f2c29b';
const OUTLINE = 'rgba(6,18,44,0.38)';

/* Proper mini-illustrations for every store item: a snowy scene backdrop
   with the item drawn large in its real colours — never an emoji. */
function Face({ cy = 54, r = 21, eyes = true }: { cy?: number; r?: number; eyes?: boolean }) {
  return (<>
    <circle cx={50 - r} cy={cy + 2} r={r * 0.24} fill={SKIN} stroke={OUTLINE} />
    <circle cx={50 + r} cy={cy + 2} r={r * 0.24} fill={SKIN} stroke={OUTLINE} />
    <ellipse cx="50" cy={cy} rx={r} ry={r * 1.08} fill={SKIN} stroke={OUTLINE} strokeWidth="1.4" />
    {eyes && <>
      <circle cx={50 - r * 0.36} cy={cy - 1} r="2.1" fill="#26221e" />
      <circle cx={50 + r * 0.36} cy={cy - 1} r="2.1" fill="#26221e" />
      <circle cx={50 - r * 0.36 + 0.7} cy={cy - 1.7} r="0.7" fill="#fff" />
      <circle cx={50 + r * 0.36 + 0.7} cy={cy - 1.7} r="0.7" fill="#fff" />
    </>}
    <path d={`M${50 - r * 0.3} ${cy + r * 0.42} Q50 ${cy + r * 0.62} ${50 + r * 0.3} ${cy + r * 0.42}`} fill="none" stroke="#b96a4a" strokeWidth="2.2" strokeLinecap="round" />
    <ellipse cx={50 - r * 0.62} cy={cy + r * 0.3} rx="3.4" ry="2" fill="#ff9a8a" opacity=".55" />
    <ellipse cx={50 + r * 0.62} cy={cy + r * 0.3} rx="3.4" ry="2" fill="#ff9a8a" opacity=".55" />
  </>);
}
const BareHair = () => <path d="M29 50 Q27 29 50 28 Q73 29 71 50 Q68 37 59 35 Q50 41 41 35 Q32 38 29 50Z" fill="#4a2a10" />;
const NoneBadge = () => (<>
  <circle cx="78" cy="22" r="11" fill="#12306b" stroke="#8fa8c4" strokeWidth="2" />
  <circle cx="78" cy="22" r="6.5" fill="none" stroke="#cfe4f7" strokeWidth="2.4" />
  <path d="M73.5 26.5 L82.5 17.5" stroke="#cfe4f7" strokeWidth="2.4" strokeLinecap="round" />
</>);

function SkiPair({ fill, w = 13, len = 74 }: { fill: string; w?: number; len?: number }) {
  const y = 50 - len / 2;
  const ski = (x: number) => (
    <g key={x}>
      <path d={`M${x} ${y + 10} Q${x} ${y} ${x + w / 2} ${y} Q${x + w} ${y} ${x + w} ${y + 10} L${x + w} ${y + len - 5} Q${x + w} ${y + len} ${x + w / 2} ${y + len} Q${x} ${y + len} ${x} ${y + len - 5}Z`}
        fill={fill} stroke={OUTLINE} strokeWidth="1.4" />
      <path d={`M${x + w * 0.3} ${y + 8} L${x + w * 0.3} ${y + len - 8}`} stroke="#fff" strokeWidth="2" opacity=".45" strokeLinecap="round" />
      <rect x={x - 1.5} y="44" width={w + 3} height="9" rx="2.5" fill="#14264d" stroke="#9fd6ff" strokeWidth="1" />
      <rect x={x + w / 2 - 2} y="40" width="4" height="5" rx="1.4" fill="#8a97ad" />
    </g>
  );
  return (<>
    <g transform="rotate(-16 50 50)">{ski(50 - w - 5)}{ski(55)}</g>
    <path d="M14 86 q6-4 12-1 M74 88 q7-3 12 1" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" opacity=".9" />
  </>);
}

function Swatch({ it, look }: { it: Item; look: Look }) {
  const d = it.d;
  const skiCol = hexc(itemById(look.skiColor)?.d.color ?? 0xe83030);
  const col = d.color !== undefined ? hexc(d.color) : '#8fa8c4';
  const gid = `art-${it.id.replace(/[^a-z0-9]/gi, '')}`;
  let body: React.ReactNode = null;
  let defs: React.ReactNode = null;

  switch (it.cat) {
    case 'ski':
      body = <SkiPair fill={skiCol} w={Math.round((d.w ?? 0.11) * 110)} len={Math.round((d.len ?? 1.7) * 44)} />;
      break;
    case 'skiColor':
      body = (<>
        <SkiPair fill={col} />
        <path d="M80 12 q7 10 0 15 q-7-5 0-15Z" fill={col} stroke="#fff" strokeWidth="1.6" />
      </>);
      break;
    case 'skiDesign': {
      const pat: Record<string, React.ReactNode> = {
        solid: <rect width="16" height="16" fill={skiCol} />,
        stripes: <><rect width="16" height="16" fill={skiCol} /><rect width="6" height="16" fill="#fff" /></>,
        checker: <><rect width="16" height="16" fill="#fff" /><rect width="8" height="8" fill={skiCol} /><rect x="8" y="8" width="8" height="8" fill={skiCol} /></>,
        chevron: <><rect width="16" height="16" fill={skiCol} /><path d="M0 12 L8 4 L16 12 L16 16 L8 8 L0 16Z" fill="#fff" /></>,
        flame: <><rect width="16" height="16" fill="#ff6a1f" /><path d="M8 16 Q2 9 6 3 Q8 8 10 5 Q15 10 8 16Z" fill="#ffe14a" /></>,
        stars: <><rect width="16" height="16" fill={skiCol} /><path d="M8 2 l1.6 3.4 3.7.5-2.7 2.6.7 3.7L8 10.4l-3.3 1.8.7-3.7L2.7 5.9l3.7-.5Z" fill="#fff" /></>,
        camo: <><rect width="16" height="16" fill={skiCol} /><ellipse cx="4" cy="5" rx="4.5" ry="3" fill="#00000055" /><ellipse cx="12" cy="12" rx="5" ry="3.4" fill="#ffffff88" /><ellipse cx="13" cy="3" rx="3.4" ry="2.4" fill="#12306b66" /></>,
      };
      defs = <pattern id={`${gid}-p`} width="16" height="16" patternUnits="userSpaceOnUse">{pat[d.kind] ?? pat.solid}</pattern>;
      body = <SkiPair fill={`url(#${gid}-p)`} />;
      break;
    }
    case 'jacket': {
      const jc = hexc(d.jacket), ac = hexc(d.accent);
      defs = <clipPath id={`${gid}-c`}><path d="M34 24 L18 32 L24 58 L31 55 V86 H69 V55 L76 58 L82 32 L66 24 Q50 33 34 24Z" /></clipPath>;
      body = (<>
        {d.style === 'hoodie' && <path d="M32 28 Q50 6 68 28 Q58 36 50 36 Q42 36 32 28Z" fill={jc} stroke={OUTLINE} strokeWidth="1.4" />}
        <path d="M34 24 L18 32 L24 58 L31 55 V86 H69 V55 L76 58 L82 32 L66 24 Q50 33 34 24Z" fill={jc} stroke={OUTLINE} strokeWidth="1.6" />
        <g clipPath={`url(#${gid}-c)`}>
          <path d="M31 24 h13 V86 H31Z" fill="#fff" opacity=".14" />
          {d.style === 'puffer' && [40, 52, 64, 76].map((y) => <path key={y} d={`M16 ${y} H84`} stroke="#00000044" strokeWidth="3" />)}
          {d.style === 'race' && <><path d="M31 62 L69 40 V52 L31 74Z" fill={ac} /><path d="M31 78 L69 56 V62 L31 84Z" fill={ac} opacity=".65" /></>}
          {d.style === 'hoodie' && <path d="M38 72 h24 l-4 12 H42Z" fill="#00000030" stroke={ac} strokeWidth="1.6" />}
        </g>
        <path d="M34 24 Q50 33 66 24 L62 17 Q50 24 38 17Z" fill={ac} stroke={OUTLINE} />
        <path d="M50 29 V86" stroke={ac} strokeWidth="3" />
        <path d="M31 80 H69" stroke={ac} strokeWidth="4" />
        {d.style === 'hoodie' && <path d="M44 30 l-2 10 M56 30 l2 10" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />}
      </>);
      break;
    }
    case 'pants': {
      const wide = !!d.wide;
      body = (<>
        <path d={wide
          ? 'M30 16 H70 L76 84 H57 L50 44 L43 84 H24Z'
          : 'M33 16 H67 L70 84 H55 L50 42 L45 84 H30Z'} fill={col} stroke={OUTLINE} strokeWidth="1.6" />
        <path d="M33 16 h10 V84 h-8Z" fill="#fff" opacity=".13" transform={wide ? 'translate(-3 0)' : undefined} />
        <rect x={wide ? 29 : 32} y="14" width={wide ? 42 : 36} height="9" rx="3" fill="#14264d" />
        <rect x="45" y="15.5" width="10" height="6" rx="2" fill="none" stroke="#ffc933" strokeWidth="1.8" />
        <path d="M36 28 q6 5 12 2 M64 28 q-6 5-12 2" fill="none" stroke="#ffffff66" strokeWidth="2" />
        <path d={wide ? 'M24 78 H43 M57 78 H76' : 'M30 78 H45 M55 78 H70'} stroke="#00000044" strokeWidth="4" />
      </>);
      break;
    }
    case 'helmet': {
      if (d.style === 'none') { body = <><Face /><BareHair /><path d="M26 46 Q28 20 50 19 Q72 20 74 46" fill="none" stroke="#8fa8c4" strokeWidth="2.4" strokeDasharray="5 5" /><NoneBadge /></>; break; }
      body = (<>
        {d.style === 'ears' && <><path d="M32 30 L28 10 L45 20Z" fill={col} stroke={OUTLINE} /><path d="M68 30 L72 10 L55 20Z" fill={col} stroke={OUTLINE} /><path d="M34 25 L32 16 L41 21Z M66 25 L68 16 L59 21Z" fill="#ffd6ec" /></>}
        {d.style === 'horns' && <><path d="M30 32 Q12 30 10 12 Q22 22 33 24Z" fill="#f2e8d5" stroke={OUTLINE} /><path d="M70 32 Q88 30 90 12 Q78 22 67 24Z" fill="#f2e8d5" stroke={OUTLINE} /></>}
        {d.style === 'fin' && <path d="M50 4 Q62 16 56 30 L44 30 Q42 14 50 4Z" fill={col} stroke={OUTLINE} strokeWidth="1.4" />}
        <Face cy={58} />
        <path d="M26 54 Q26 24 50 23 Q74 24 74 54 L66 54 Q64 40 50 39 Q36 40 34 54Z" fill={col} stroke={OUTLINE} strokeWidth="1.6" />
        <path d="M31 42 Q34 29 47 27" fill="none" stroke="#fff" strokeWidth="3.4" opacity=".55" strokeLinecap="round" />
        {d.style === 'racer' && <path d="M44 24 h12 l-2 15 H46Z" fill="#e83030" opacity=".9" />}
        {d.style === 'classic' && [40, 50, 60].map((x) => <rect key={x} x={x - 2.4} y="30" width="4.8" height="9" rx="2.4" fill="#14264d" opacity=".55" />)}
        <rect x="25" y="52" width="50" height="6" rx="3" fill="#14264d" />
        <path d="M34 58 l4 9 M66 58 l-4 9" stroke="#14264d" strokeWidth="3" strokeLinecap="round" />
      </>);
      break;
    }
    case 'headwear': {
      if (d.kind === 'none') { body = <><Face /><BareHair /><NoneBadge /></>; break; }
      body = (<>
        <Face cy={58} />
        {d.kind === 'beanie' && <><path d="M27 50 Q28 26 50 25 Q72 26 73 50Z" fill={col} stroke={OUTLINE} strokeWidth="1.5" />
          {[36, 44, 52, 60].map((x) => <path key={x} d={`M${x} 28 Q${x - 2} 39 ${x - 1} 49`} stroke="#00000033" strokeWidth="2.6" fill="none" />)}
          <rect x="25" y="47" width="50" height="9" rx="4" fill={col} stroke={OUTLINE} strokeWidth="1.4" />
          <circle cx="50" cy="21" r="7" fill="#fff" stroke={OUTLINE} /></>}
        {d.kind === 'cap' && <><path d="M28 48 Q30 27 50 26 Q70 27 72 48Z" fill={col} stroke={OUTLINE} strokeWidth="1.5" />
          <path d="M50 26 v22 M36 30 Q40 39 40 48 M64 30 Q60 39 60 48" stroke="#00000033" strokeWidth="2.2" fill="none" />
          <path d="M24 48 Q50 40 82 47 Q84 54 74 55 Q48 50 26 55 Q20 52 24 48Z" fill={col} stroke={OUTLINE} strokeWidth="1.4" />
          <circle cx="50" cy="25" r="3.4" fill="#fff" /></>}
        {d.kind === 'bandana' && <><path d="M27 48 Q29 27 50 26 Q71 27 73 48 L66 50 Q63 38 50 37 Q37 38 34 50Z" fill={col} stroke={OUTLINE} strokeWidth="1.5" />
          {[38, 50, 62].map((x) => <circle key={x} cx={x} cy="33" r="2.2" fill="#fff" opacity=".85" />)}
          <circle cx="73" cy="47" r="4" fill={col} stroke={OUTLINE} />
          <path d="M75 50 l7 14-8-2-3 6Z" fill={col} stroke={OUTLINE} /></>}
        {d.kind === 'phones' && <><BareHair />
          <path d="M27 58 Q25 26 50 25 Q75 26 73 58" fill="none" stroke={col} strokeWidth="6" />
          <rect x="19" y="50" width="15" height="24" rx="7" fill={col} stroke={OUTLINE} strokeWidth="1.4" />
          <rect x="66" y="50" width="15" height="24" rx="7" fill={col} stroke={OUTLINE} strokeWidth="1.4" />
          <rect x="23" y="55" width="7" height="14" rx="3.5" fill="#5cc0ff" /><rect x="70" y="55" width="7" height="14" rx="3.5" fill="#5cc0ff" /></>}
      </>);
      break;
    }
    case 'hair': {
      const hc = col;
      const tops: Record<string, React.ReactNode> = {
        fade: <path d="M29 50 Q28 30 50 29 Q72 30 71 50 Q67 38 50 37 Q33 38 29 50Z" fill={hc} />,
        crop: <path d="M28 52 Q26 27 50 26 Q74 27 72 52 L66 42 L58 47 L50 41 L42 47 L34 42Z" fill={hc} />,
        curly: <>{[34, 43, 52, 61, 68].map((x, i) => <circle key={x} cx={x} cy={34 - (i % 2) * 4} r="9" fill={hc} />)}<circle cx="30" cy="44" r="8" fill={hc} /><circle cx="70" cy="44" r="8" fill={hc} /></>,
        long: <><path d="M26 84 Q22 30 50 26 Q78 30 74 84 L63 84 Q66 50 62 40 Q50 46 38 40 Q34 50 37 84Z" fill={hc} /></>,
        wavy: <path d="M27 54 Q24 28 42 26 Q50 20 60 26 Q76 29 73 54 Q70 40 62 44 Q56 36 48 42 Q40 36 34 44 Q29 41 27 54Z" fill={hc} />,
        messy: <path d="M28 52 L24 34 L34 40 L34 24 L44 34 L50 20 L56 34 L66 24 L66 40 L76 34 L72 52 Q64 40 50 40 Q36 40 28 52Z" fill={hc} />,
        braid: <><path d="M28 52 Q26 27 50 26 Q74 27 72 52 Q66 39 50 38 Q34 39 28 52Z" fill={hc} />
          {[56, 66, 76].map((y, i) => <ellipse key={y} cx={72 - i * 2} cy={y} rx="7" ry="6" fill={hc} stroke={OUTLINE} />)}
          <circle cx="66" cy="85" r="3.4" fill="#ff4fa8" /></>,
        pony: <><path d="M28 52 Q26 27 50 26 Q74 27 72 52 Q66 39 50 38 Q34 39 28 52Z" fill={hc} />
          <path d="M68 32 Q86 44 80 78 Q74 62 66 48Z" fill={hc} stroke={OUTLINE} />
          <circle cx="68" cy="33" r="4.4" fill="#ff4fa8" /></>,
      };
      body = <><Face cy={56} />{tops[d.style] ?? tops.crop}
        <path d="M36 33 Q44 28 54 30" fill="none" stroke="#ffffff55" strokeWidth="2.6" strokeLinecap="round" /></>;
      break;
    }
    case 'goggles': {
      if (it.id === 'gg_none') { body = <><Face /><BareHair /><NoneBadge /></>; break; }
      const lens = hexc(d.lens), frame = hexc(d.frame);
      body = (<>
        <Face cy={56} eyes={false} /><BareHair />
        <rect x="16" y="46" width="68" height="9" rx="4" fill="#14264d" />
        <path d="M24 42 h52 q6 0 6 7 v5 q0 10-10 10 H58 q-4 0-8-5 q-4 5-8 5 H28 q-10 0-10-10 v-5 q0-7 6-7Z" fill={frame} stroke={OUTLINE} strokeWidth="1.5" />
        <path d="M27 46 h46 q4 0 4 4 v3 q0 7-7 7 H58 q-5 0-8-4 q-3 4-8 4 H30 q-7 0-7-7 v-3 q0-4 4-4Z" fill={lens} />
        <path d="M31 59 L47 46 h9 L40 59Z" fill="#fff" opacity=".5" />
        <path d="M58 59 L68 48 h5 L64 59Z" fill="#fff" opacity=".35" />
      </>);
      break;
    }
    case 'glasses': {
      if (it.id === 'gs_none') { body = <><Face /><BareHair /><NoneBadge /></>; break; }
      const lens = hexc(d.lens), frame = hexc(d.frame);
      const round = it.id.includes('round'), sport = it.id.includes('sport');
      body = (<>
        <Face cy={56} eyes={false} /><BareHair />
        <path d="M18 48 L28 50 M82 48 L72 50" stroke={frame} strokeWidth="3.4" strokeLinecap="round" />
        {round ? <>
          <circle cx="38" cy="55" r="12" fill={lens} fillOpacity=".82" stroke={frame} strokeWidth="3.4" />
          <circle cx="62" cy="55" r="12" fill={lens} fillOpacity=".82" stroke={frame} strokeWidth="3.4" />
          <path d="M50 51 q0-3 0 0" stroke={frame} strokeWidth="3" />
        </> : sport ? <>
          <path d="M24 46 h52 l-4 13 q-1 5-7 5 H58 q-5 0-8-4 q-3 4-8 4 h-7 q-6 0-7-5Z" fill={lens} stroke={frame} strokeWidth="3" />
          <path d="M31 60 L46 47 h8 L40 60Z" fill="#fff" opacity=".45" />
        </> : <>
          <path d="M26 46 h20 q3 0 2 4 l-2 9 q-1 6-8 6 q-8 0-10-7 l-3-8 q-1-4 1-4Z" fill={lens} fillOpacity=".88" stroke={frame} strokeWidth="3" />
          <path d="M74 46 H54 q-3 0-2 4 l2 9 q1 6 8 6 q8 0 10-7 l3-8 q1-4-1-4Z" fill={lens} fillOpacity=".88" stroke={frame} strokeWidth="3" />
          <path d="M46 49 h8" stroke={frame} strokeWidth="3.4" />
          <path d="M31 61 L41 48 h5 L37 61Z" fill="#fff" opacity=".4" />
        </>}
      </>);
      break;
    }
    case 'faceAcc': {
      if (d.kind === 'none') { body = <><Face /><BareHair /><NoneBadge /></>; break; }
      body = (<>
        <Face cy={52} eyes={d.kind !== 'paint'} /><BareHair />
        {d.kind === 'mask' && <><path d="M31 56 Q50 50 69 56 L66 76 Q50 84 34 76Z" fill={col} stroke={OUTLINE} strokeWidth="1.5" />
          {[62, 68].map((y) => <path key={y} d={`M36 ${y} Q50 ${y + 4} 64 ${y}`} stroke="#ffffff44" strokeWidth="2.2" fill="none" />)}
          <path d="M31 58 L22 52 M69 58 L78 52" stroke={col} strokeWidth="3" /></>}
        {d.kind === 'warmer' && <><path d="M28 62 Q50 54 72 62 L74 86 Q50 94 26 86Z" fill={col} stroke={OUTLINE} strokeWidth="1.5" />
          {[70, 78].map((y) => <path key={y} d={`M29 ${y} Q50 ${y + 6} 71 ${y}`} stroke="#ffffff55" strokeWidth="2.6" fill="none" />)}</>}
        {d.kind === 'paint' && <><circle cx="42" cy="50" r="2.1" fill="#26221e" /><circle cx="58" cy="50" r="2.1" fill="#26221e" />
          <path d="M33 58 l12 4 M33 65 l12 4 M67 58 l-12 4 M67 65 l-12 4" stroke={col} strokeWidth="3.6" strokeLinecap="round" />
          <path d="M40 38 h20" stroke={col} strokeWidth="4" strokeLinecap="round" /></>}
      </>);
      break;
    }
    case 'gloves': {
      const glove = (x: number, flip: boolean) => (
        <g transform={`translate(${x} 0) ${flip ? 'scale(-1 1) translate(-44 0)' : ''}`}>
          <path d="M14 86 V44 Q14 24 30 24 Q44 24 44 42 V58 Q54 50 58 58 Q60 66 44 74 V86Z" fill={col} stroke={OUTLINE} strokeWidth="1.6" transform="translate(-8 0)" />
          <path d="M12 40 Q20 30 30 32" fill="none" stroke="#ffffff66" strokeWidth="3" strokeLinecap="round" transform="translate(-8 0)" />
          <rect x="-2" y="78" width="38" height="10" rx="3" fill="#14264d" />
          <rect x="-2" y="78" width="38" height="4" rx="2" fill="#5cc0ff" />
        </g>
      );
      body = <>{glove(8, false)}{glove(52, true)}</>;
      break;
    }
    case 'boots': {
      const boot = (x: number, y: number, s: number) => (
        <g transform={`translate(${x} ${y}) scale(${s})`}>
          <path d="M8 6 h26 v34 q14 3 22 12 q5 6-2 8 H8Z" fill={col} stroke={OUTLINE} strokeWidth="1.8" />
          <path d="M8 6 h10 v54 H8Z" fill="#fff" opacity=".16" />
          <rect x="6" y="4" width="30" height="9" rx="3.5" fill="#14264d" />
          {[20, 32].map((yy) => <g key={yy}><rect x="8" y={yy} width="27" height="6" rx="2.5" fill="#14264d" opacity=".75" /><rect x="27" y={yy + 0.8} width="9" height="4.4" rx="1.6" fill="#c9d4e0" /></g>)}
          <path d="M4 60 h56 q4 0 4 4 q0 4-4 4 H4Z" fill="#1a1c24" />
          <path d="M38 44 q10 3 15 9" fill="none" stroke="#ffffff55" strokeWidth="3" strokeLinecap="round" />
        </g>
      );
      body = <>{boot(6, 22, 0.92)}{boot(34, 8, 1.02)}</>;
      break;
    }
    case 'back': case 'special': {
      const torso = <path d="M34 34 Q50 27 66 34 L70 88 H30Z" fill="#2b4a73" stroke={OUTLINE} strokeWidth="1.5" />;
      if (d.kind === 'none') { body = <><Face cy={30} r={15} /><path d="M35 24 Q50 12 65 24 Q60 15 50 15 Q40 15 35 24Z" fill="#4a2a10" />{torso}<NoneBadge /></>; break; }
      if (d.kind === 'backpack') body = (<>
        <path d="M30 24 Q50 14 70 24 L74 82 Q50 90 26 82Z" fill={col} stroke={OUTLINE} strokeWidth="1.6" />
        <path d="M38 22 Q50 12 62 22" fill="none" stroke="#14264d" strokeWidth="4" />
        <path d="M30 42 H70" stroke="#14264d" strokeWidth="3" opacity=".55" />
        <rect x="37" y="52" width="26" height="24" rx="7" fill="#0000002e" stroke="#ffffff77" strokeWidth="2" />
        <path d="M37 62 h26" stroke="#fff" strokeWidth="2.4" opacity=".7" />
        <rect x="45" y="38" width="10" height="8" rx="2" fill="#ffc933" />
        <path d="M34 28 Q38 20 47 18" stroke="#ffffff77" strokeWidth="3.4" fill="none" strokeLinecap="round" />
      </>);
      else if (d.kind === 'cape') body = (<>
        <path d="M34 30 Q10 48 16 90 Q34 80 50 88 Q66 80 84 90 Q90 48 66 30 Q50 40 34 30Z" fill={col} stroke={OUTLINE} strokeWidth="1.6" />
        <path d="M38 40 Q28 62 30 84 M62 40 Q72 62 70 84" stroke="#00000033" strokeWidth="3.4" fill="none" />
        <Face cy={30} r={15} /><path d="M35 24 Q50 12 65 24 Q60 15 50 15 Q40 15 35 24Z" fill="#26221e" />
        {torso}
        <circle cx="50" cy="40" r="5" fill="#ffc933" stroke="#b97e0a" strokeWidth="1.6" />
      </>);
      else if (d.kind === 'scarf') body = (<>
        <path d="M62 52 Q86 58 84 84 L68 80 Q70 64 58 58Z" fill={col} stroke={OUTLINE} strokeWidth="1.5" />
        <path d="M66 66 l16 4 M68 76 l15 4" stroke="#fff" strokeWidth="3" opacity=".75" />
        <Face cy={36} r={18} /><path d="M32 30 Q50 14 68 30 Q62 20 50 20 Q38 20 32 30Z" fill="#4a2a10" />
        <path d="M30 56 Q50 47 70 56 L68 68 Q50 60 32 68Z" fill={col} stroke={OUTLINE} strokeWidth="1.5" />
        <path d="M34 88 Q36 70 50 68 Q64 70 66 88Z" fill="#2b4a73" />
      </>);
      else if (d.kind === 'antenna') body = (<>
        <Face cy={56} /><BareHair />
        <path d="M28 48 Q30 28 50 27 Q70 28 72 48" fill="none" stroke="#14264d" strokeWidth="5" />
        <path d="M50 27 Q52 14 64 10" fill="none" stroke="#8a97ad" strokeWidth="3" strokeLinecap="round" />
        <circle cx="66" cy="10" r="11" fill={col} opacity=".28" />
        <circle cx="66" cy="10" r="6.5" fill={col} stroke="#fff" strokeWidth="1.8" />
        <circle cx="63.6" cy="7.6" r="1.9" fill="#fff" />
      </>);
      else if (d.kind === 'tail') body = (<>
        <path d="M58 84 Q92 78 88 44 Q86 20 64 14 Q78 34 68 54 Q60 70 44 76Z" fill={col} stroke={OUTLINE} strokeWidth="1.6" />
        <path d="M64 14 Q78 34 68 54 Q76 30 64 14Z" fill="#fff" opacity=".9" />
        <path d="M62 66 Q76 60 82 46" fill="none" stroke="#0000002b" strokeWidth="3.4" strokeLinecap="round" />
        <Face cy={36} r={17} /><path d="M33 30 Q50 15 67 30 Q61 21 50 21 Q39 21 33 30Z" fill="#4a2a10" />
        <path d="M34 88 Q36 58 50 56 Q64 58 66 88Z" fill="#2b4a73" stroke={OUTLINE} />
      </>);
      else body = <>{torso}<NoneBadge /></>;
      break;
    }
    default:
      body = <><Face /><BareHair /><NoneBadge /></>;
  }

  return (
    <svg viewBox="0 0 100 100" className="item-art" role="img" aria-label={it.name}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3d7fc9" /><stop offset="62%" stopColor="#1d4d8f" /><stop offset="100%" stopColor="#123a7d" />
        </linearGradient>
        {defs}
      </defs>
      <rect width="100" height="100" fill={`url(#${gid})`} />
      <circle cx="84" cy="14" r="7" fill="#ffd23d" opacity=".9" />
      <path d="M0 74 L20 46 L34 66 L48 40 L66 68 L80 50 L100 74 V100 H0Z" fill="#ffffff2b" />
      <path d="M6 82 l5-12 5 12Z M84 84 l5-12 5 12Z" fill="#155c39" opacity=".8" />
      <ellipse cx="50" cy="94" rx="52" ry="14" fill="#eaf6ff" />
      {body}
      <circle cx="14" cy="16" r="1.6" fill="#fff" opacity=".9" /><circle cx="30" cy="9" r="1.2" fill="#fff" opacity=".8" />
    </svg>
  );
}

function StatBar({ label, v }: { label: string; v: number }) {
  return (
    <div className="flex items-center gap-2 text-xs"><span className="w-20 text-sky-200/80">{label}</span>
      <div className="flex-1 h-2 rounded-full bg-navy/70 overflow-hidden"><div className="h-full bg-gradient-to-r from-sky-400 to-cyan-200" style={{ width: `${Math.min(100, Math.max(6, (v - 0.95) / 0.3 * 100))}%` }} /></div></div>
  );
}

// ---------------- tabs ----------------
type TabId = 'characters' | 'outfits' | 'hairstyles' | 'accessories' | 'gear' | 'collections';
const TABS: { id: TabId; label: string; icon: IconName }[] = [
  { id: 'characters', label: 'Characters', icon: 'skier' },
  { id: 'outfits', label: 'Outfits', icon: 'jacket' },
  { id: 'hairstyles', label: 'Hairstyles', icon: 'hair' },
  { id: 'accessories', label: 'Accessories', icon: 'goggles' },
  { id: 'gear', label: 'Gear', icon: 'store' },
  { id: 'collections', label: 'Collections', icon: 'trophy' },
];
const SUBS: Record<Exclude<TabId, 'characters' | 'collections'>, { id: string; label: string }[]> = {
  outfits: [
    { id: 'all', label: 'All' },
    { id: 'jackets', label: 'Jackets' },
    { id: 'hoodies', label: 'Hoodies' },
    { id: 'pants', label: 'Pants' },
  ],
  hairstyles: [
    { id: 'all', label: 'All' },
    { id: 'hair', label: 'Hair' },
    { id: 'headwear', label: 'Headwear' },
  ],
  accessories: [
    { id: 'all', label: 'All' },
    { id: 'goggles', label: 'Goggles' },
    { id: 'glasses', label: 'Glasses' },
    { id: 'faceAcc', label: 'Face' },
    { id: 'back', label: 'Back' },
    { id: 'special', label: 'Special' },
  ],
  gear: [
    { id: 'all', label: 'All' },
    { id: 'ski', label: 'Skis' },
    { id: 'skiColor', label: 'Ski Colour' },
    { id: 'skiDesign', label: 'Ski Design' },
    { id: 'gloves', label: 'Gloves' },
    { id: 'boots', label: 'Boots' },
  ],
};

/** Items visible for a tab + sub-chip. Hoodies are jacket items with d.style === 'hoodie'. */
function itemsFor(tab: TabId, sub: string): Item[] {
  switch (tab) {
    case 'outfits':
      if (sub === 'jackets') return itemsOf('jacket').filter((i) => i.d.style !== 'hoodie');
      if (sub === 'hoodies') return itemsOf('jacket').filter((i) => i.d.style === 'hoodie');
      if (sub === 'pants') return itemsOf('pants');
      return [...itemsOf('jacket'), ...itemsOf('pants')];
    case 'hairstyles':
      if (sub === 'hair') return itemsOf('hair');
      if (sub === 'headwear') return itemsOf('headwear');
      return [...itemsOf('hair'), ...itemsOf('headwear')];
    case 'accessories':
      if (sub === 'all') return [...itemsOf('goggles'), ...itemsOf('glasses'), ...itemsOf('faceAcc'), ...itemsOf('back'), ...itemsOf('special')];
      return itemsOf(sub as Cat);
    case 'gear':
      if (sub === 'all') return [...itemsOf('ski'), ...itemsOf('skiColor'), ...itemsOf('skiDesign'), ...itemsOf('gloves'), ...itemsOf('boots')];
      return itemsOf(sub as Cat);
    default:
      return [];
  }
}

/** First item category of a tab (used to pick the initial selection + focus). */
function firstCat(tab: TabId, sub: string): Cat {
  const list = itemsFor(tab, sub);
  return (list[0]?.cat ?? 'ski') as Cat;
}

// ---------------- collections (DISPLAY-ONLY: no prices, no bundles, no discounts) ----------------
interface CollectionDef { id: string; name: string; blurb: string; members: string[]; tab: TabId; sub: string }
const COLLECTIONS: CollectionDef[] = [
  { id: 'arctic', name: 'Arctic Pro Set', blurb: 'Anya\'s frost-pattern kit — ice-blue shell, crystal lenses, long flow.', members: ['jk_frost', 'pt_arctic', 'gg_mirror', 'hr_long'], tab: 'outfits', sub: 'all' },
  { id: 'street', name: 'Street Freestyle Set', blurb: 'Jax\'s oversized hoodie, baggy pants, shades and a packed bag.', members: ['jk_hoodie', 'pt_baggy', 'gs_sun', 'bk_backpack'], tab: 'outfits', sub: 'all' },
  { id: 'gold', name: 'Gold Legend Set', blurb: 'Kai\'s gold-and-black legend kit, head to toe.', members: ['jk_gold', 'pt_black', 'gg_gold', 'bt_gold'], tab: 'outfits', sub: 'all' },
  { id: 'racing', name: 'Racing Pro Set', blurb: 'Marcus\'s aero race suit with mirror lenses and a racer helmet.', members: ['jk_race', 'pt_navy', 'gg_mirror', 'hm_racer'], tab: 'outfits', sub: 'all' },
];

// ---------------- equip helpers (per-character overrides, CONTRACT §9–§10) ----------------
/** Write one equip into BOTH charLooks[selected][slot] AND equipped[slot], plus goggles/glasses mutual exclusion (§9 rule 3). */
function writeEquip(d: SaveData, it: Item) {
  const sel = d.characters?.selected ?? 'rookie';
  if (!d.characters) d.characters = { owned: ['rookie'], selected: 'rookie' };
  if (!d.charLooks) d.charLooks = {};
  if (!d.charLooks[sel]) d.charLooks[sel] = {} as Look;
  const overrides = d.charLooks[sel];
  overrides[it.cat] = it.id;
  d.equipped[it.cat] = it.id;
  if (it.cat === 'glasses' && it.id !== 'gs_none') { overrides.goggles = 'gg_none'; d.equipped.goggles = 'gg_none'; }
  if (it.cat === 'goggles' && it.id !== 'gg_none') { overrides.glasses = 'gs_none'; d.equipped.glasses = 'gs_none'; }
}

/** Unequip restores that character's defaultLook slot in BOTH charLooks and equipped (§9 rule 7). */
function writeUnequip(d: SaveData, it: Item) {
  const sel = d.characters?.selected ?? 'rookie';
  const fallback = characterById(sel)?.defaultLook[it.cat];
  if (!fallback) return;
  if (!d.charLooks) d.charLooks = {};
  if (!d.charLooks[sel]) d.charLooks[sel] = {} as Look;
  d.charLooks[sel][it.cat] = fallback;
  d.equipped[it.cat] = fallback;
}

export function Garage({ preview, onBack }: { preview: LobbyScene | null; onBack: () => void }) {
  const save = useSave();
  const selectedId = save.characters?.selected ?? 'rookie';
  const [tab, setTab] = useState<TabId>('characters');
  const [sub, setSub] = useState<string>('all');
  const [cat, setCat] = useState<Cat>('ski');
  const [sel, setSel] = useState<string>(save.equipped.ski);
  const [selChar, setSelChar] = useState<string>(selectedId);
  const [confirm, setConfirm] = useState<Item | null>(null);
  const [confirmChar, setConfirmChar] = useState<CharacterDef | null>(null);
  const lastX = useRef<number | null>(null);

  const visibleItems = useMemo(() => itemsFor(tab, sub), [tab, sub]);
  const item = itemById(sel) ?? visibleItems[0];
  const owned = (id: string) => save.owned.includes(id);
  const charOwned = (id: string) => (save.characters?.owned ?? ['rookie']).includes(id);
  const selCharDef = characterById(selChar) ?? CHARACTERS[0];
  const previewCharDef = tab === 'characters' ? selCharDef : (characterById(selectedId) ?? CHARACTERS[0]);

  useEffect(() => { updateSave((d) => { syncUnlocks(d); }); }, []);
  useEffect(() => {
    preview?.setMode('garage', 0.17);
    return () => { preview?.setMode('menu', 0); };
  }, [preview]);
  useEffect(() => {
    if (!preview) return;
    // Defer the model rebuild one frame so the click paints instantly;
    // rapid clicking cancels stale rebuilds instead of queueing them.
    const raf = requestAnimationFrame(() => {
      const look = tab === 'characters'
        ? resolveCharLook(selCharDef, save.charLooks?.[selCharDef.id])
        : { ...save.equipped, [cat]: sel } as Look;
      const vis = charVisualsOf(previewCharDef);
      preview.setLook(look, vis.build, vis.char);
    });
    return () => cancelAnimationFrame(raf);
  }, [preview, tab, selCharDef, previewCharDef, save.charLooks, save.equipped, cat, sel]);
  useEffect(() => {
    preview?.setFocus(tab === 'characters' || tab === 'collections' ? 'all' : FOCUS[cat]);
  }, [preview, tab, cat]);
  useEffect(() => { return () => { if (preview) { const vis = charVisualsOf(characterById(selectedId) ?? CHARACTERS[0]); preview.setLook(save.equipped, vis.build, vis.char); } }; /* eslint-disable-next-line */ }, [preview]);

  const switchTab = (t: TabId) => {
    sfx('tab');
    setTab(t);
    if (t === 'characters') { setSelChar(selectedId); return; }
    if (t === 'collections') return;
    setSub('all');
    const c = firstCat(t, 'all');
    setCat(c);
    setSel(save.equipped[c]);
  };
  const switchSub = (s: string) => {
    sfx('click');
    setSub(s);
    const c = firstCat(tab, s);
    setCat(c);
    setSel(save.equipped[c]);
  };
  const jumpToItem = (id: string, t: TabId, s: string) => {
    const it = itemById(id);
    if (!it) return;
    sfx('click');
    setTab(t); setSub(s); setCat(it.cat); setSel(id);
  };

  const equip = (it: Item) => { sfx('equip'); updateSave((d) => { writeEquip(d, it); }); };
  const unequip = (it: Item) => {
    sfx('equip');
    updateSave((d) => { writeUnequip(d, it); });
    const fallback = characterById(selectedId)?.defaultLook[it.cat];
    if (fallback) setSel(fallback);
  };
  const buy = (it: Item) => {
    if (save.coins < it.price) { sfx('deny'); return; }
    sfx('buy');
    updateSave((d) => { d.coins -= it.price; d.stats.coinsSpent += it.price; if (!d.owned.includes(it.id)) d.owned.push(it.id); writeEquip(d, it); });
    setConfirm(null);
  };

  const buyChar = (c: CharacterDef) => {
    if (save.coins < c.price) { sfx('deny'); return; }
    sfx('buy');
    updateSave((d) => {
      d.coins -= c.price; d.stats.coinsSpent += c.price;
      if (!d.characters) d.characters = { owned: ['rookie'], selected: 'rookie' };
      if (!d.characters.owned.includes(c.id)) d.characters.owned.push(c.id);
      d.characters.selected = c.id;
      d.equipped = resolveCharLook(c, d.charLooks?.[c.id]);
    });
    setSelChar(c.id);
    setConfirmChar(null);
  };
  const selectChar = (c: CharacterDef) => {
    sfx('equip');
    updateSave((d) => {
      if (!d.characters) d.characters = { owned: ['rookie'], selected: 'rookie' };
      d.characters.selected = c.id;
      d.equipped = resolveCharLook(c, d.charLooks?.[c.id]);
    });
    setSelChar(c.id);
  };
  const previewChar = (c: CharacterDef) => { sfx('click'); setSelChar(c.id); };

  const isOwned = item ? owned(item.id) : false;
  const equipped = item ? save.equipped[item.cat] === item.id : false;
  const met = item ? itemUnlockMet(save, item.id) : false;
  const canBuy = item ? item.unlock.t === 'coins' && !isOwned : false;
  const isDefault = item ? characterById(selectedId)?.defaultLook[item.cat] === item.id : false;
  const lookNow = { ...save.equipped, [cat]: sel } as Look;
  const charIsSelected = selCharDef.id === selectedId;
  const charIsOwned = charOwned(selCharDef.id);

  return (
    <div className="h-full flex flex-col screen-in">
      <Header title="Store" onBack={onBack} sub="Drag to rotate" right={<div className="glass rounded-xl px-4 py-2"><Coin n={save.coins} className="text-amber-200 text-xl" /></div>} />
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3 px-3 sm:px-6 pb-4">
        <div className="relative flex-1 min-h-[22vh] touch-none cursor-grab active:cursor-grabbing outline-none focus-visible:ring-2 focus-visible:ring-sky-300 rounded-2xl"
          role="application" tabIndex={0}
          aria-label={`3D showroom: ${previewCharDef.name}. Drag or use arrow keys to rotate, scroll to zoom.`}
          onPointerDown={(e) => { if (preview) preview.dragging = true; lastX.current = e.clientX; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => { if (preview?.dragging && lastX.current !== null) { preview.drag(e.clientX - lastX.current); lastX.current = e.clientX; } }}
          onPointerUp={() => { if (preview) preview.dragging = false; lastX.current = null; }} onPointerCancel={() => { if (preview) preview.dragging = false; lastX.current = null; }}
          onWheel={(e) => preview?.zoom(e.deltaY)}
          onDoubleClick={() => preview?.resetView()}
          onKeyDown={(e) => {
            if (!preview) return;
            if (e.key === 'ArrowLeft') { preview.drag(-26); e.preventDefault(); }
            else if (e.key === 'ArrowRight') { preview.drag(26); e.preventDefault(); }
            else if (e.key === '+' || e.key === '=') preview.zoom(-1);
            else if (e.key === '-') preview.zoom(1);
          }}>
          {/* showroom name plate + controls hint */}
          <div className="absolute left-2 bottom-2 right-[8.75rem] sm:right-auto pointer-events-none">
            <div className="glass-panel px-3.5 py-2">
              <div className="font-display font-black italic uppercase text-xl leading-none">{previewCharDef.name}</div>
              <div className="text-[11px] text-sky-200/85 mt-0.5">{previewCharDef.title} · drag to rotate · scroll to zoom · double-click to reset</div>
            </div>
          </div>
          <div className="absolute right-2 bottom-2 flex gap-1.5">
            <button type="button" aria-label="Rotate left" className="glass-pill glass-pill-btn"
              onPointerDown={(e) => e.stopPropagation()} onClick={() => { sfx('rotate'); preview?.drag(-42); }}><Icon name="chevron-left" size={20} /></button>
            <button type="button" aria-label="Rotate right" className="glass-pill glass-pill-btn"
              onPointerDown={(e) => e.stopPropagation()} onClick={() => { sfx('rotate'); preview?.drag(42); }}><Icon name="chevron-right" size={20} /></button>
            <button type="button" aria-label="Reset view" className="glass-pill glass-pill-btn"
              onPointerDown={(e) => e.stopPropagation()} onClick={() => preview?.resetView()}><Icon name="restart" size={20} /></button>
          </div>
        </div>
        <Panel className="lg:w-[470px] shrink-0 min-h-0 flex flex-col max-h-[62vh] lg:max-h-none">
          <div className="flex gap-1.5 p-3 overflow-x-auto shrink-0 border-b border-sky-300/15">
            {TABS.map((t) => (
              <button key={t.id} onClick={() => switchTab(t.id)} className={`shrink-0 px-3 py-2 rounded-xl font-display font-extrabold uppercase text-sm tracking-wide transition-all ${tab === t.id ? 'bg-sky-400 text-navy' : 'bg-navy2/60 text-sky-100 hover:bg-navy2'}`}>
                <span className="tab-art"><Icon name={t.icon} size={22} /></span>{t.label}
              </button>
            ))}
          </div>
          {tab !== 'characters' && tab !== 'collections' && (
            <div className="flex gap-1.5 px-3 pt-3 overflow-x-auto shrink-0">
              {SUBS[tab].map((s) => (
                <button key={s.id} onClick={() => switchSub(s.id)} className={`shrink-0 px-2.5 py-1 rounded-lg text-xs font-display font-extrabold uppercase tracking-wide transition-all ${sub === s.id ? 'bg-sky-300 text-navy' : 'bg-navy/60 text-sky-200 hover:bg-navy/80'}`}>{s.label}</button>
              ))}
            </div>
          )}
          <div className="flex-1 min-h-0 overflow-y-auto p-3">
            {tab === 'characters' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {CHARACTERS.map((c) => {
                  const o = charOwned(c.id), isSel = c.id === selectedId, isPreview = c.id === selChar;
                  const rs = RARITY_STYLE[c.rarity];
                  return (
                    <div key={c.id} role="button" tabIndex={0} onMouseEnter={() => sfx('hover')} onClick={() => previewChar(c)}
                      onKeyDown={(e) => { if (e.key === 'Enter') previewChar(c); }}
                      className={`relative rounded-xl p-3 text-left border-2 transition-all cursor-pointer ${isPreview ? '-translate-y-0.5' : 'hover:-translate-y-0.5'}`}
                      style={{ borderColor: isPreview ? rs.border : `${rs.border}88`, background: isSel ? 'rgba(92,192,255,0.14)' : 'rgba(10,26,58,0.5)', boxShadow: `0 0 14px ${rs.glow}` }}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-display font-black italic uppercase text-xl leading-none truncate">{c.name}</div>
                          <div className="text-[11px] text-sky-200/70 mt-0.5 truncate">{c.title}</div>
                        </div>
                        <RarityBadge rarity={c.rarity} />
                      </div>
                      <div className="text-xs text-sky-100/90 leading-snug mt-2">{c.desc}</div>
                      <div className="text-[11px] font-semibold text-emerald-300 mt-1.5">{modsText(c.mods)}</div>
                      <div className="flex items-center justify-between mt-2">
                        <span className="text-[11px] font-display font-extrabold tracking-wide">
                          {isSel ? <span className="text-emerald-300 inline-flex items-center gap-1"><Icon name="check" size={16} /> SELECTED</span> : o ? <span className="text-sky-300">OWNED</span> : <Coin n={c.price} className="text-amber-200 text-xs" />}
                        </span>
                        <span className="flex gap-1.5">
                          <button type="button" onClick={(e) => { e.stopPropagation(); previewChar(c); }} className="px-2 py-1 rounded-lg bg-navy/70 border border-sky-300/30 text-[11px] font-display font-extrabold uppercase">Preview</button>
                          {!o && <button type="button" onClick={(e) => { e.stopPropagation(); setConfirmChar(c); }} className="px-2 py-1 rounded-lg bg-gradient-to-b from-amber-300 to-orange-500 text-[#2b0e00] text-[11px] font-display font-extrabold uppercase">Buy</button>}
                          {o && !isSel && <button type="button" onClick={(e) => { e.stopPropagation(); selectChar(c); }} className="px-2 py-1 rounded-lg bg-sky-400 text-navy text-[11px] font-display font-extrabold uppercase">Select</button>}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {tab === 'collections' && (
              <div className="grid grid-cols-1 gap-2.5">
                {COLLECTIONS.map((col) => (
                  <div key={col.id} className="rounded-xl p-3 border border-sky-300/20 bg-navy/50">
                    <div className="font-display font-black italic uppercase text-xl leading-none">{col.name}</div>
                    <div className="text-xs text-sky-100/90 leading-snug mt-1">{col.blurb}</div>
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {col.members.map((mid) => {
                        const mi = itemById(mid);
                        if (!mi) return null;
                        const o = owned(mid), eq = save.equipped[mi.cat] === mid;
                        return (
                          <button key={mid} onClick={() => jumpToItem(mid, col.tab, col.sub)} className="px-2 py-1 rounded-lg bg-navy/70 border border-sky-300/20 text-[11px] font-semibold hover:bg-navy/90">
                            {mi.name} {eq ? <Icon name="check" size={15} /> : o ? <span className="text-sky-300">· owned</span> : null}
                          </button>
                        );
                      })}
                    </div>
                    <div className="mt-2.5"><Btn variant="ghost" onClick={() => jumpToItem(col.members[0], col.tab, col.sub)}>View items <Icon name="chevron-right" size={18} /></Btn></div>
                  </div>
                ))}
                <div className="text-[11px] text-sky-200/60 leading-snug">Collections group existing items for inspiration only — buy each item individually in its own tab. No bundle prices or discounts.</div>
              </div>
            )}
            {tab !== 'characters' && tab !== 'collections' && (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                {visibleItems.map((it) => {
                  const o = owned(it.id), eq = save.equipped[it.cat] === it.id, lock = !o && !(it.unlock.t === 'coins');
                  const rs = RARITY_STYLE[it.rarity ?? 'common'];
                  return (
                    <button key={it.id} onMouseEnter={() => sfx('hover')} onClick={() => { sfx('click'); setSel(it.id); setCat(it.cat); }}
                      className={`relative rounded-xl p-1.5 text-center border transition-all ${sel === it.id ? 'bg-sky-400/20 -translate-y-0.5' : 'bg-navy/50 hover:bg-navy/80'}`}
                      style={{ borderColor: sel === it.id ? rs.border : `${rs.border}55`, boxShadow: sel === it.id ? `0 0 12px ${rs.glow}` : 'none' }}>
                      <div className="flex justify-end"><RarityBadge rarity={it.rarity ?? 'common'} /></div>
                      <div className="aspect-square rounded-lg overflow-hidden mt-1 border border-sky-300/20"><Swatch it={it} look={lookNow} /></div>
                      <div className="text-[11px] font-bold leading-tight mt-1 h-7 flex items-center justify-center">{it.name}</div>
                      <div className="text-[10px] font-display font-extrabold tracking-wide">
                        {eq ? <span className="text-emerald-300">EQUIPPED</span> : o ? <span className="text-sky-300">OWNED</span> : lock ? <span className="text-amber-300 inline-flex items-center gap-1 justify-center"><Icon name="lock" size={15} /> LOCKED</span> : <Coin n={it.price} className="text-amber-200 text-xs" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <div className="p-4 border-t border-sky-300/15 shrink-0">
            {tab === 'characters' && (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2"><span className="font-display font-black italic uppercase text-2xl leading-none">{selCharDef.name}</span><RarityBadge rarity={selCharDef.rarity} /></div>
                    <div className="text-xs text-sky-200/70 mt-1">{selCharDef.title} — {selCharDef.desc}</div>
                    <div className="text-xs text-emerald-300 font-semibold mt-1">{modsText(selCharDef.mods)}</div>
                    <div className="text-xs text-sky-200/70 mt-1">{charIsSelected ? 'Currently selected' : charIsOwned ? 'In your collection' : `Costs ${selCharDef.price} coins`}</div>
                  </div>
                </div>
                <div className="mt-3 flex gap-2">
                  {charIsSelected && <Btn variant="ghost" disabled className="flex-1">Selected <Icon name="check" size={20} /></Btn>}
                  {!charIsSelected && charIsOwned && <Btn variant="primary" className="flex-1" onClick={() => selectChar(selCharDef)}>Select</Btn>}
                  {!charIsOwned && <Btn variant="hot" className="flex-1" disabled={save.coins < selCharDef.price} onClick={() => setConfirmChar(selCharDef)}>{save.coins < selCharDef.price ? `Need ${selCharDef.price - save.coins} more coins` : `Buy · ${selCharDef.price} coins`}</Btn>}
                </div>
              </>
            )}
            {tab === 'collections' && (
              <div className="text-sm text-sky-100/90 leading-snug">Collections are display-only groupings. Tap any member item to jump to its tab and buy or equip it there — there is nothing to buy here.</div>
            )}
            {tab !== 'characters' && tab !== 'collections' && item && (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2"><span className="font-display font-black italic uppercase text-2xl leading-none">{item.name}</span><RarityBadge rarity={item.rarity ?? 'common'} /></div>
                    <div className="text-xs text-sky-200/70 mt-1">{isOwned ? (equipped ? 'Currently equipped' : 'In your collection') : canBuy ? `Costs ${item.price} coins` : `Unlock: ${unlockText(item.id)}`}</div>
                  </div>
                </div>
                {item.cat === 'ski' && <div className="mt-2 space-y-1"><StatBar label="Top speed" v={item.d.top} /><StatBar label="Grip" v={item.d.grip} /><StatBar label="Boost" v={item.d.boost} /></div>}
                <div className="mt-3 flex gap-2">
                  {isOwned && !equipped && <Btn variant="primary" className="flex-1" onClick={() => equip(item)}>Equip</Btn>}
                  {isOwned && equipped && !isDefault && <Btn variant="ghost" className="flex-1" onClick={() => unequip(item)}>Unequip</Btn>}
                  {isOwned && equipped && isDefault && <Btn variant="ghost" disabled className="flex-1">Equipped <Icon name="check" size={20} /></Btn>}
                  {!isOwned && canBuy && <Btn variant="hot" className="flex-1" disabled={save.coins < item.price} onClick={() => setConfirm(item)}>{save.coins < item.price ? `Need ${item.price - save.coins} more coins` : `Buy · ${item.price} coins`}</Btn>}
                  {!isOwned && !canBuy && <Btn variant="ghost" disabled className="flex-1">{met ? 'Unlocking…' : <span className="inline-flex items-center gap-1.5"><Icon name="lock" size={18} /> {unlockText(item.id)}</span>}</Btn>}
                </div>
              </>
            )}
          </div>
        </Panel>
      </div>
      {confirm && (
        <div className="fixed inset-0 z-40 bg-navy/80 flex items-center justify-center p-4" onClick={() => setConfirm(null)}>
          <Panel className="p-6 max-w-sm w-full pop text-center"><div onClick={(e) => e.stopPropagation()}>
            <div className="font-display font-black text-2xl uppercase">Confirm purchase</div>
            <div className="my-3 text-sky-100">Buy <b>{confirm.name}</b> for <Coin n={confirm.price} className="text-amber-200" />?</div>
            <div className="text-xs text-sky-200/70 mb-4">Balance after: {(save.coins - confirm.price).toLocaleString()} coins</div>
            <div className="flex gap-2"><Btn variant="ghost" className="flex-1" sound="back" onClick={() => setConfirm(null)}>Cancel</Btn><Btn variant="hot" className="flex-1" sound="buy" onClick={() => buy(confirm)}>Buy</Btn></div>
          </div></Panel>
        </div>
      )}
      {confirmChar && (
        <div className="fixed inset-0 z-40 bg-navy/80 flex items-center justify-center p-4" onClick={() => setConfirmChar(null)}>
          <Panel className="p-6 max-w-sm w-full pop text-center"><div onClick={(e) => e.stopPropagation()}>
            <div className="font-display font-black text-2xl uppercase">Confirm purchase</div>
            <div className="my-3 text-sky-100">Buy <b>{confirmChar.name}</b> ({confirmChar.title}) for <Coin n={confirmChar.price} className="text-amber-200" />?</div>
            <div className="text-xs text-emerald-300 font-semibold mb-1">{modsText(confirmChar.mods)}</div>
            <div className="text-xs text-sky-200/70 mb-4">Balance after: {(save.coins - confirmChar.price).toLocaleString()} coins · {confirmChar.name} will be selected.</div>
            <div className="flex gap-2"><Btn variant="ghost" className="flex-1" sound="back" onClick={() => setConfirmChar(null)}>Cancel</Btn><Btn variant="hot" className="flex-1" sound="buy" onClick={() => buyChar(confirmChar)}>Buy</Btn></div>
          </div></Panel>
        </div>
      )}
    </div>
  );
}
