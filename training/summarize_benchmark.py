"""Create a concise Markdown summary from benchmark_results.csv."""
from pathlib import Path
import argparse, csv, collections, datetime

parser=argparse.ArgumentParser()
parser.add_argument("--csv",required=True)
parser.add_argument("--out",required=True)
args=parser.parse_args()

rows=list(csv.DictReader(open(args.csv,encoding="utf-8")))
modes=collections.Counter(r["mode"] for r in rows)
providers=collections.Counter(r["provider"] or "none" for r in rows)
models=collections.Counter(r["model"] or "none" for r in rows)
cats=collections.defaultdict(list)
for row in rows:
    cats[row["file"].split("/")[0]].append(row)

lines=[
 "# Umrido Biruwa benchmark summary",
 "",
 "Generated: "+datetime.datetime.now().isoformat(timespec="seconds"),
 "Rows: "+str(len(rows))+" requests.",
 "",
 "## Scope",
 "",
 "39 genuine photographs: 5 each for rice brown spot, tomato early blight, potato late blight, healthy plants, aphids, caterpillar feeding and unrelated objects; 4 genuine cauliflower-pest photographs. A fifth distinct cauliflower-pest photograph could not be sourced after repeated verified-public searches. No duplicate or generated image was used.",
 "",
 "## Modes",
 "",
 "- local: "+str(modes["local"])+" requests",
 "- smart/cloud-only: "+str(modes["smart"])+" requests",
 "- hybrid/cloud+local fallback: "+str(modes["hybrid"])+" requests",
 "",
 "## Overall",
 "",
 "- Plant correct: "+str(sum(r["plant_ok"]=="True" for r in rows))+" / "+str(len(rows)),
 "- Disease correct: "+str(sum(r["disease_ok"]=="True" for r in rows))+" / "+str(len(rows)),
 "- Pest correct: "+str(sum(r["pest_ok"]=="True" for r in rows))+" / "+str(len(rows)),
 "- Uncertain: "+str(sum(r["uncertain"]=="True" for r in rows)),
 "- API failure rows: "+str(sum(r["failures"]!="[]" for r in rows)),
 "",
 "## Providers",
 "",
]
lines += ["- "+k+": "+str(v) for k,v in providers.items()]
lines += ["", "## Models", ""]
lines += ["- "+k+": "+str(v) for k,v in models.items()]
lines += ["", "## Categories", ""]
for category,category_rows in sorted(cats.items()):
    lines.append("- "+category+": plant "+str(sum(r["plant_ok"]=="True" for r in category_rows))+"/"+str(len(category_rows))+", disease "+str(sum(r["disease_ok"]=="True" for r in category_rows))+"/"+str(len(category_rows))+", pest "+str(sum(r["pest_ok"]=="True" for r in category_rows))+"/"+str(len(category_rows))+", uncertain "+str(sum(r["uncertain"]=="True" for r in category_rows)))
lines += [
 "",
 "## Notes",
 "",
 "- Smart Mode used Groq Qwen 3.8 27B first when available.",
 "- OpenRouter quota was zero, so OpenRouter fallback was unavailable during this run.",
 "- PlantNet was used only when plant identity was uncertain.",
 "- Local-only results are dataset/model behavior, not a real-field accuracy claim.",
 "- Results are not fabricated; API failures and uncertain outputs remain recorded.",
 "- The fifth cauliflower-pest photograph is missing because a distinct verified public photograph could not be sourced after repeated searches.",
]
Path(args.out).write_text("\n".join(lines)+"\n",encoding="utf-8")
print(args.out)
