# Estimates a Basketball-Reference advanced line from a per-game line, for players whose advanced table could not be read.
# Standard box-score approximations; OBPM, DBPM and BPM are left at 0 (neutral). Checked against players with real lines (see __main__).
def est(line):
    f = line.split('|'); g, mp, pts, trb, ast, stl, blk, tov, fg, m3, a3, p3, ft, fta = [float(x) for x in f[3:4] + f[4:17]]
    ftm = fta * ft; fgm = max(0.1, (pts - m3 - ftm) / 2); fga = fgm / (fg or 0.45); k = 48 / max(1, mp)
    ts = pts / (2 * (fga + 0.44 * fta)) if fga + fta > 0 else 0.5
    trbp = trb / mp * 53.3; drbp = trbp * 1.45; astp = 100 * ast * k / max(10, 41 - fgm * k)
    stlp = stl * k; blkp = blk / mp * 96; tovp = 100 * tov / max(0.1, fga + 0.44 * fta + tov); usg = 0.9 * (fga + 0.44 * fta + tov) * k
    return '%s|%d|%.3f|%.3f|%.1f|%.1f|%.1f|%.1f|%.1f|%.1f|%.1f|0.0|0.0|0.0' % (f[0], round(g * mp), ts, fta / max(0.1, fga), drbp, trbp, astp, stlp, blkp, tovp, usg)
if __name__ == '__main__':
    raw = {l.split('|')[0]: l.strip() for l in open('raw27.txt', encoding='utf-8')}
    for l in open('adv27.txt', encoding='utf-8'):
        n = l.split('|')[0]
        if n in ('Domantas Sabonis', 'Josh Giddey', 'Jrue Holiday', 'Walker Kessler', 'Klay Thompson', 'Cam Spencer'): print(l.strip()); print(est(raw[n])); print()
