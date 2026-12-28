#!/bin/sh
set -eu
umask 077

if [ "$#" -ne 1 ] || [ ! -f "$1" ]; then
    printf '%s\n' 'Usage: sh preview-file.sh FILE' >&2
    exit 1
fi

source_file=$1
extension=$(printf '%s' "${source_file##*.}" | tr '[:upper:]' '[:lower:]')
case "$extension" in
    jpeg) extension=jpg ;;
    htm) extension=html ;;
    png|jpg|webp|gif|pdf|html|md|txt|csv|tsv|log|json|yaml|yml) ;;
    *) printf '%s\n' 'Unsupported file extension.' >&2; exit 1 ;;
esac

scratchpad=$(CDPATH='' cd -- "$(dirname -- "$0")/scratchpad" && pwd -P)
temporary=$(mktemp "$scratchpad/.preview.XXXXXXXX")
trap 'rm -f -- "$temporary"' EXIT
head -c 10485761 -- "$source_file" > "$temporary"
size=$(wc -c < "$temporary")
if [ "$size" -lt 1 ] || [ "$size" -gt 10485760 ]; then
    printf '%s\n' 'Files must be between 1 byte and 10 MiB.' >&2
    exit 1
fi

file_id=$(tr -d '-' < /proc/sys/kernel/random/uuid)
destination="$scratchpad/$file_id.$extension"
ln -T -- "$temporary" "$destination"
printf '%s\n' "/opt/tmux-browser/scratchpad/$file_id.$extension"
