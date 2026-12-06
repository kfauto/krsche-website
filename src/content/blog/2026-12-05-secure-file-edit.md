---
title: "Editing really secret files on your machine is harder than you think"
image: "2026-12-05-secret-file-edit-docker.png"
imageAlt: "The docker run command from the post that starts the private-editor container without network access, with a read-only file system and tmpfs working directories"
timetoreadmins: 5
slug: "secure-file-edit"
date: "05.12.2026"
tags: [docker, security, homelab, ai-assisted]
---

Every now and then I need to work with a file that I really don't want lying around in plaintext: a config backup full of private keys and password hashes, an `.env` file, exported credentials. Usually they sit on disk encrypted. But to do anything with them, I have to decrypt them first.

The obvious way is to decrypt the file into a folder and open it in the editor. But then the plaintext sits on my disk. The backup tool picks it up, the search index reads it, and every program running as my user can access it.

That last part matters more than it used to. AI agents and coding harnesses now run more or less autonomously on our machines, with the same file access as our user. They search through folders, read whatever looks relevant and send it to a model, often a cloud model. An agent doesn't need bad intentions to read a decrypted file it comes across while looking for something else. Once the content is in the model's context, I no longer control where it goes.

Most of these tools have controls for this: sandboxes, permission prompts, ignore lists or allowed directories. They help, and I use them. But they're no guarantee either: a setting can be misconfigured, a sandbox can have gaps, a permission prompt gets approved too quickly, and the next update might change how things work. I'd rather the plaintext not be reachable in the first place. My editor's AI features and extensions are the same problem on a smaller scale.

And deleting the file afterwards doesn't reliably remove it from an SSD.

So I wanted a place where the decrypted file can exist for a few minutes, without network access, and that is gone when I'm done. We can use a Docker container with tmpfs to help us do exactly that.

## The idea

A container that:

1. has no network,
2. has a read-only filesystem,
3. can only write to tmpfs, which lives in RAM,
4. shares exactly one folder with the host, through which only encrypted or sanitised files pass,
5. and is deleted when I exit the shell.

> **tmpfs**
> A filesystem that lives in memory instead of on a disk. When it's unmounted, its content is gone. In Docker, a tmpfs mount only exists as long as the container runs.

## 1. Build the image

The image only needs a few tools to view, edit and decrypt files, and we can easily build it inline:

```sh
docker build --pull -t private-editor:ubuntu24.04 - <<'DOCKERFILE'
FROM ubuntu:24.04
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
       less vim nano gnupg openssl \
    && rm -rf /var/lib/apt/lists/*

CMD ["bash", "--noprofile", "--norc"]
DOCKERFILE
```

The Dockerfile comes in through stdin (the `-` after the tag), so there is no build context and no files from the current folder can end up in the image.

## 2. Turn off swap in Docker Desktop

On macOS and Windows, Docker Desktop runs all containers in a Linux VM, and that VM has swap enabled by default. In my case it was set to 1024 MiB. Swap is disk space the VM uses when its RAM runs low, and that would include our tmpfs.

In Docker Desktop go to `Settings -> Resources` and set `Swap` to `0 MiB`. I've set it to 0 for good. Keep in mind that this setting applies to all your containers, not just this one.

On Linux without Docker Desktop there is no VM, so this step doesn't exist there.

## 3. Start the container

Create a working directory and set the `umask` first:

```sh
umask 077 # files and folders created in this shell are only accessible by the current user
mkdir -p ~/temp-private/secret-edit
cd ~/temp-private/secret-edit
```

> **umask**
> Decides which permissions new files and folders do *not* get. `077` removes all permissions for group and others.

> **The numbers**
> Each digit stands for one group: user (you), group, others. Each digit is the sum of read (`4`), write (`2`) and execute (`1`), so `7` means all three and `0` means none. The umask is masked away from the defaults (`666` for files, `777` for folders), so with `077` new files get `600` (read and write for you only) and new folders get `700`. More details on [Wikipedia](https://en.wikipedia.org/wiki/Umask).

Then start the container from that directory, because `-v .:/exchange` mounts the current directory:

```bash
docker run \
  --network none \
  --rm \
  --user $(id -u):$(id -g) \
  --read-only \
  --log-driver none \
  --memory 512m \
  --memory-swap 512m \
  --tmpfs /work:rw,noexec,nosuid,nodev,size=256m,mode=0700,uid=$(id -u),gid=$(id -g) \
  --tmpfs /tmp:rw,noexec,nosuid,nodev,size=64m,mode=0700,uid=$(id -u),gid=$(id -g) \
  --env HOME=/work \
  --env TMPDIR=/tmp \
  --env HISTFILE=/dev/null \
  --workdir /work \
  -it \
  -v .:/exchange private-editor:ubuntu24.04 \
  bash --noprofile --norc
```

What the flags do:

- `--network none`: only a loopback interface. Even if a tool wanted to phone home, it couldn't.
- `--read-only`: the root filesystem is read-only, so nothing can be written outside the tmpfs mounts and `/exchange`.
- `--tmpfs /work` and `--tmpfs /tmp`: the only writable places, in RAM, limited in size and only accessible by our user. `noexec,nosuid,nodev` means nothing stored there can be executed. We store data there, not programs.
- `--memory 512m` and `--memory-swap 512m`: a memory limit with no extra swap on top, so the container's memory, including the tmpfs, can't be swapped out to disk. More on that in the pitfalls below.
- `--rm`: the container is deleted on exit, and the tmpfs content with it.
- `--log-driver none`: by default Docker stores everything a container prints in a log file on the host. With an interactive shell, that includes every file you `cat`.
- `HISTFILE=/dev/null` and `bash --noprofile --norc`: no shell history, no startup scripts.
- `HOME=/work` and `TMPDIR=/tmp`: tools like vim write their config and temp files into tmpfs.
- `--user $(id -u):$(id -g)`: runs as your user instead of root, so files written to `/exchange` belong to you on the host.
- `-v .:/exchange`: the one place where files can enter or leave the container. This mounts the current working directory (where you start the container from) to `/exchange` inside the container. Never decrypt a file here, because it will be written to disk.

## 4. Work inside the container

The workflow is always the same: copy the encrypted file in, decrypt it in tmpfs, work on it, and only copy out what is safe to land on disk.

```sh
cp /exchange/secrets.enc /work/        # copy the encrypted file into tmpfs
# decrypt it here, with whatever tool it was encrypted with
less secrets.txt                       # view
vim secrets.txt                        # edit
# encrypt it again, or remove the secrets, then copy only that file out
cp secrets-redacted.txt /exchange/
exit                                   # container and tmpfs are gone
```

## Things that are easy to get wrong

### 1. `/exchange` is your disk

Everything in the container is in RAM, except `/exchange`. Never decrypt directly into it, and only copy files there that are encrypted or sanitised.

### 2. Editing a file inside `/exchange`

vim creates a swap file (`.secrets.txt.swp`) next to the file it edits, and that swap file contains the content. Open a file in `/exchange` and the swap file ends up on your host. Always copy to `/work` first and edit there.

### 3. Your terminal remembers

The container forgets everything, but your terminal app doesn't.

- If you `cat` the decrypted file, the content is in the scrollback, and some terminals restore their scrollback after a restart.
- `less` uses a separate screen and usually leaves nothing behind.
- The same goes for copy and paste: clipboard managers can keep a history.
- Also don't pass passwords as command line arguments, let the tool prompt for them.

### 4. RAM isn't always only RAM

tmpfs lives in RAM, but RAM can be swapped out to disk. That can happen at three levels:

- **Docker Desktop's VM:** covered by setting swap to 0 in step 2.
- **The container:** `--memory` and `--memory-swap` with the same value give the container no swap at all, the same trick as in my [Strata post](https://fabiankirschner.de/blog/strata-server-freeze-due-to-memory-management). This still protects you if the Docker Desktop setting gets turned back on, and on Linux without Docker Desktop it's what keeps the tmpfs out of the host's swap. The tmpfs sizes count towards that limit, so if you make them bigger, raise the limit too (256m + 64m fit into 512m here).
- **The host:** Docker Desktop's VM is just one process on your Mac or PC, and the host can still swap out its memory as a whole. Docker can't control that. On macOS the swap is encrypted by default, so I'm fine with that.

## Check that it took effect

Inside the container:

```bash
cat /proc/net/route                    # only the header line: no routes, nowhere to send packets
grep -E ' /(work|tmp) ' /proc/mounts   # both should be tmpfs
touch /test                            # should fail with "Read-only file system"
grep SwapTotal /proc/meminfo           # "0 kB" if swap is off in Docker Desktop
```

## Conclusion

The whole setup is one image and one `docker run` command. It keeps the plaintext off the disk and away from the network. It won't help if your machine is already compromised, and it can't tell whether you really removed every secret. That part is still on you.

I'd rather spend a few minutes on this than wonder later where my private keys ended up.