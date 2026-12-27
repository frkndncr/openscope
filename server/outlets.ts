import type { OutletKind } from './types.ts';

/**
 * Who stands behind a website. Only well-documented cases are listed; everything
 * else is "unrated" rather than guessed.
 */
const STATE = 'aa.com.tr trthaber.com trtworld.com trt.net.tr aljazeera.com aljazeera.net rt.com tass.com tass.ru ria.ru sputnikglobe.com sputniknews.com xinhuanet.com news.cn cgtn.com globaltimes.cn chinadaily.com.cn people.com.cn ecns.cn presstv.ir irna.ir mehrnews.com tasnimnews.com kcna.kp sana.sy telesurenglish.net telesurtv.net granma.cu prensa-latina.cu plenglish.com spa.gov.sa wam.ae qna.org.qa bna.bh petra.gov.jo vietnamplus.vn vnanet.vn belta.by azertag.az kazinform.kz inform.kz trend.az almayadeen.net alarabiya.net english.ahram.org.eg ahram.org.eg mena.org.eg aps.dz map.ma mapnews.ma sudannow.info voanews.com rferl.org rfa.org'.split(' ');
const PUBLIC = 'bbc.co.uk bbc.com dw.com france24.com rfi.fr francetvinfo.fr npr.org pbs.org cbc.ca radio-canada.ca abc.net.au sbs.com.au rnz.co.nz nhk.or.jp kbs.co.kr yle.fi svt.se sverigesradio.se nrk.no dr.dk ruv.is rte.ie rtve.es rtp.pt rai.it rainews.it ard.de tagesschau.de zdf.de orf.at srf.ch swissinfo.ch rts.ch nos.nl vrt.be rtbf.be ceskatelevize.cz polskieradio.pl err.ee lsm.lv lrt.lt ert.gr rtvslo.si hrt.hr channelstv.com'.split(' ');

const kinds = new Map<string, OutletKind>([...STATE.map((d) => [d, 'state'] as const), ...PUBLIC.map((d) => [d, 'public'] as const)]);

export function outletKind(domain: string): OutletKind {
  const host = domain.toLowerCase().replace(/^www\./, '');
  for (let part = host; part.includes('.'); part = part.slice(part.indexOf('.') + 1)) {
    const kind = kinds.get(part);
    if (kind) return kind;
  }
  if (/(^|\.)(gov|gob|gouv|govt|gub|go|mil|gc)(\.[a-z]{2})?$/.test(host) || /(^|\.)(europa\.eu|who\.int|un\.org|nato\.int|iaea\.org|icc-cpi\.int)$/.test(host)) return 'official';
  return 'unrated';
}
