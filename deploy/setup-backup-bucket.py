"""Makes the private backup bucket and its own key, then adds them to .env.

Asks for the B2 master key, which stays in memory only. Does what section 8 of
docs/b2-setup.md describes. Run once on the VPS:

    python3 deploy/setup-backup-bucket.py
"""
import base64
import getpass
import json
import secrets
import sys
import urllib.error
import urllib.request
from pathlib import Path

ENV_FILE = Path(__file__).resolve().parent.parent / ".env"
AUTHORIZE_URL = "https://api.backblazeb2.com/b2api/v4/b2_authorize_account"
BUCKET_PREFIX = "own-space-backups-"
KEY_NAME = "own-space-backup"
KEEP_DAYS = 30
TIMEOUT_SECONDS = 30


def send(url, authorization, body=None):
    """Calls the B2 Native API and returns the JSON answer, or exits."""
    data = None if body is None else json.dumps(body).encode()
    request = urllib.request.Request(url, data, {"Authorization": authorization})
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        name = url.rsplit("/", 1)[-1]
        sys.exit(f"{name} failed: {error.code} {error.read().decode()}")


def main():
    if "B2_BACKUP_" in ENV_FILE.read_text():
        sys.exit("STOP: .env already has B2_BACKUP_ values")
    key_id = input("Master keyID: ").strip()
    key = getpass.getpass("Master applicationKey (hidden): ").strip()
    if not key_id or not key:
        sys.exit("STOP: keyID or applicationKey is empty")

    basic = base64.b64encode(f"{key_id}:{key}".encode()).decode()
    account = send(AUTHORIZE_URL, f"Basic {basic}")
    api = account["apiInfo"]["storageApi"]["apiUrl"] + "/b2api/v4/"

    def call(name, **body):
        body["accountId"] = account["accountId"]
        return send(api + name, account["authorizationToken"], body)

    bucket = call(
        "b2_create_bucket",
        bucketName=BUCKET_PREFIX + secrets.token_hex(3),
        bucketType="allPrivate",
        defaultServerSideEncryption={"mode": "SSE-B2", "algorithm": "AES256"},
        lifecycleRules=[
            {
                "fileNamePrefix": "db/",
                "daysFromUploadingToHiding": KEEP_DAYS,
                "daysFromHidingToDeleting": 1,
            }
        ],
    )
    print("Made bucket", bucket["bucketName"])
    # No deleteFiles: a leaked key cannot remove old backups.
    new_key = call(
        "b2_create_key",
        keyName=KEY_NAME,
        capabilities=["writeFiles", "readFiles"],
        bucketIds=[bucket["bucketId"]],
    )
    with ENV_FILE.open("a") as env:
        env.write(f"B2_BACKUP_BUCKET={bucket['bucketName']}\n")
        env.write(f"B2_BACKUP_KEY_ID={new_key['applicationKeyId']}\n")
        env.write(f"B2_BACKUP_APPLICATION_KEY={new_key['applicationKey']}\n")
    print("Added the backup key to .env")


if __name__ == "__main__":
    main()
