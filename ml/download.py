"""Fetch only optical/label pairs referenced by the three official split files."""

import argparse
import base64
import hashlib
import json
import shutil
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.error import URLError
from urllib.parse import quote, urlencode
from urllib.request import urlopen

from ml.manifest import BUCKET, HAND, OFFICIAL, SPLITS, manifests


def listing(prefix):
    query = {"prefix": prefix.as_posix() + "/", "fields": "nextPageToken,items(name,md5Hash)"}
    objects = {}
    while True:
        with urlopen(f"https://storage.googleapis.com/storage/v1/b/{BUCKET}/o?{urlencode(query)}",
                     timeout=60) as response:
            page = json.load(response)
        objects.update((item["name"], item["md5Hash"]) for item in page.get("items", []))
        if "nextPageToken" not in page:
            return objects
        query["pageToken"] = page["nextPageToken"]


def checksum(path):
    with path.open("rb") as stream:
        return base64.b64encode(hashlib.file_digest(stream, "md5").digest()).decode()


def fetch(root, key, digest):
    path = root / key
    if path.is_file() and checksum(path) == digest:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    url = f"https://storage.googleapis.com/{BUCKET}/{quote(key)}"
    for attempt in range(3):
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as handle:
            temp = Path(handle.name)
        try:
            with urlopen(url, timeout=120) as response, temp.open("wb") as output:
                shutil.copyfileobj(response, output)
            if checksum(temp) != digest:
                raise OSError(f"Checksum mismatch for {key}")
            temp.replace(path)
            return
        except (OSError, URLError):
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)
        finally:
            temp.unlink(missing_ok=True)


def download(root):
    listed = listing(SPLITS)
    for filename, digest in OFFICIAL.values():
        key = (SPLITS / filename).as_posix()
        if listed.get(key) != digest:
            raise ValueError(f"Confirm changed or missing official split: {key}")
        fetch(root, key, digest)
    splits = manifests(root, check_files=False)
    listed = listing(HAND / "S2Hand") | listing(HAND / "LabelHand")
    keys = [path.relative_to(root).as_posix() for chips in splits.values()
            for chip in chips for path in (chip.image, chip.label)]
    missing = set(keys) - listed.keys()
    if missing:
        raise ValueError(f"Missing in official GCS listing: {sorted(missing)}")
    print(f"Verified {len(keys)} referenced optical and label objects", flush=True)
    with ThreadPoolExecutor(max_workers=8) as pool:
        for n, _ in enumerate(pool.map(lambda k: fetch(root, k, listed[k]), keys), 1):
            if n % 50 == 0 or n == len(keys):
                print(f"Verified on disk: {n}/{len(keys)} files", flush=True)
    for name, chips in manifests(root).items():
        print(f"{name}: {len(chips)} S2Hand + {len(chips)} LabelHand")
    print(f"Dataset ready: {root.resolve()}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, required=True)
    download(parser.parse_args().data)
