"""Build data/foods.tsv from the Ministry of Health food table (moh_mitzrachim.csv).

Usage: python3 -I scripts/build_foods.py <moh_csv> <curated_tsv> <out_tsv>
Output columns: id, name, kcal, protein, carbs, fat, fiber, unit_label, unit_grams, category, curated(1/0)
All nutrient values are per 100 g, rounded to one decimal.
"""
import csv, sys

def num(v):
    try:
        return round(float(v), 1)
    except (TypeError, ValueError):
        return 0.0

def clean(s):
    return ' '.join((s or '').replace('|', '/').replace('\t', ' ').replace('\n', ' ').split())

def main(moh, curated_path, out):
    rows = {r['Code'].strip(): r for r in csv.DictReader(open(moh, encoding='utf-8-sig'))}
    curated = []
    for line in open(curated_path, encoding='utf-8'):
        if not line.strip() or line.startswith('#'):
            continue
        code, name, unit, grams, cat = line.rstrip('\n').split('\t')
        if code not in rows:
            sys.exit('missing code ' + code)
        curated.append((code, name, unit, grams, cat))
    seen = set()
    outrows = []
    for code, name, unit, grams, cat in curated:
        r = rows[code]
        seen.add(code)
        outrows.append([code, name, num(r['food_energy']), num(r['protein']), num(r['carbohydrates']),
                        num(r['total_fat']), num(r['total_dietary_fiber']), unit, grams, cat, 1])
    skip = ('FFQ', 'תמ"י', 'תמ״י', 'לתינוקות', 'תמ"ל', 'תמ״ל')
    for code, r in rows.items():
        name = clean(r['shmmitzrach'])
        if code in seen or not name or any(s in name for s in skip):
            continue
        if not r['food_energy'].strip():
            continue
        outrows.append([code, name, num(r['food_energy']), num(r['protein']), num(r['carbohydrates']),
                        num(r['total_fat']), num(r['total_dietary_fiber']), '', '', '', 0])
    with open(out, 'w', encoding='utf-8') as f:
        f.write('id\tname\tkcal\tprotein\tcarbs\tfat\tfiber\tunit\tunit_g\tcategory\tcurated\n')
        for o in outrows:
            f.write('\t'.join(str(x) for x in o) + '\n')
    print(len(curated), 'curated,', len(outrows), 'total', file=sys.stderr)

if __name__ == '__main__':
    main(*sys.argv[1:4])
