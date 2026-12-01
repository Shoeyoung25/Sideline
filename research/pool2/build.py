# Adds the pool2 players (research/pool2/*.txt) to data.js. Only players with a per-game line and an advanced line go in.
import sys, re
src, dst = sys.argv[1], sys.argv[2]
d = 'research/pool2/'
def rows(f): return [l.rstrip('\n') for l in open(d + f, encoding='utf-8') if l.strip()]
raw = rows('raw27.txt'); adv = {l.split('|')[0]: l for l in rows('adv27.txt')}; shot = {l.split('|')[0]: l for l in rows('shot27.txt')}
k2 = {}
for f in ['k2_a.txt', 'k2_b.txt', 'k2_c.txt', 'k2_d.txt']:
    for l in rows(f):
        x = l.split('|'); m = re.match(r"(\d+)'(\d+)", x[2]); ht = int(m.group(1)) * 12 + int(m.group(2))
        k2[x[0]] = ' '.join([str(ht), x[3], x[4]] + x[5:])
keep = [l for l in raw if l.split('|')[0] in adv]
s = open(src, encoding='utf-8').read()
def q(l): return "'" + l.replace("'", "\\'") + "'"
# per game: append after the last RAW line
i = s.index("\n  ];\n\n  // Advanced stats")
s = s[:i] + ',\n    // added Dec 1 2026: every other player with 6+ games and 20+ minutes a game in rows 1-174 of the per-game table\n' + ',\n'.join('    ' + q(l) for l in keep) + s[i:]
def addarr(name, lines):
    global s
    j = s.index('var ' + name + ' = ['); k = s.index('];', j)
    s = s[:k] + ',\n    ' + ',\n    '.join(q(l) for l in lines) + s[k:]
addarr('ADV27', [adv[l.split('|')[0]] for l in keep])
addarr('SHOT27', [shot[l.split('|')[0]] for l in keep if l.split('|')[0] in shot])
j = s.index('var K27 = {'); k = s.index('\n  };', j) if '\n  };' in s[j:j+200000] else s.index('\n  }', j)
body = ',\n'.join("    " + q(n) + ": '" + k2[n] + "'" for n in [l.split('|')[0] for l in keep] if n in k2)
s = s[:k].rstrip() + ',\n' + body + s[k:]
open(dst, 'w', encoding='utf-8').write(s)
print(len(keep), 'players added;', sum(1 for l in keep if l.split('|')[0] in k2), 'with 2K27;', sum(1 for l in keep if l.split('|')[0] in shot), 'with shot profile')
