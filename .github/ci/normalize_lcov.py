"""Normalize coverage source paths and remove Node branches without a source line."""

from pathlib import Path, PurePosixPath
import sys


def normalize(component, report, root):
    source_dir = PurePosixPath(component, "src")
    output = []
    dropped = 0

    if not report.strip().endswith("end_of_record"):
        raise ValueError("LCOV report is empty or incomplete")
    for record in report.strip().split("\nend_of_record"):
        if not record.strip():
            continue
        lines = record.strip().splitlines()
        sources = [line[3:] for line in lines if line.startswith("SF:")]
        if len(sources) != 1:
            raise ValueError("LCOV record must have one source file")
        path = PurePosixPath(sources[0])
        if path.parts[:1] == ("src",):
            path = PurePosixPath(component, path)
        if not path.is_relative_to(source_dir) or ".." in path.parts:
            raise ValueError(f"Unexpected LCOV source: {path}")
        line_count = len(root.joinpath(*path.parts).read_text(encoding="utf-8").splitlines())

        branches = []
        mapped = []
        for line in lines:
            if line.startswith("SF:"):
                line = f"SF:{path}"
            if component == "backend" and line.startswith("BRDA:undefined,"):
                dropped += 1
                continue
            if line.startswith(("DA:", "BRDA:")):
                location = line.partition(":")[2].split(",", 1)[0]
                if not location.isdecimal() or not 1 <= int(location) <= line_count:
                    raise ValueError(f"Invalid LCOV location in {path}: {line}")
            if line.startswith("BRDA:"):
                branches.append(line.rsplit(",", 1)[1])
            if not line.startswith(("BRF:", "BRH:")):
                mapped.append(line)
        if branches:
            mapped += [f"BRF:{len(branches)}", f"BRH:{sum(value != '-' and int(value) > 0 for value in branches)}"]
        output.extend(mapped + ["end_of_record"])

    if not output:
        raise ValueError("LCOV report has no source records")
    return "\n".join(output) + "\n", dropped


if __name__ == "__main__":
    component, source, destination = sys.argv[1:]
    normalized, dropped = normalize(component, Path(source).read_text(encoding="utf-8"),
                                    Path(__file__).resolve().parents[2])
    Path(destination).write_text(normalized, encoding="utf-8")
    print(f"{component}: omitted {dropped} branches without a source line")
