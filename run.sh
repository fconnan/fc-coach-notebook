#!/usr/bin/env bash
# shellcheck disable=SC2086 disable=SC2068 disable=SC2012 disable=SC2046
true
set -e
IFS=''
shopt -s nullglob


function install {
    install_node
}

function _data_sync_sh {
    cat <<EOF
export GIT_SSH_COMMAND='ssh -o StrictHostKeyChecking=accept-new'
git -C $1 add -A
git -C $1 diff --cached --quiet || git -C $1 -c user.name=pi5 -c user.email=francois.connan@gmail.com commit -qm "pi5 \$(date '+%F %T')"
git -C $1 pull --rebase -q || { git -C $1 rebase --abort; echo 'conflit : données du Pi conservées, rien poussé' >&2; exit 1; }
git -C $1 push -q
EOF
}

function backup {
    local host=${DEPLOY_HOST:-francois@pi5}
    ssh "$host" "set -e
        data=~/fc/data/apps/fc-coach-notebook/data
        $(_data_sync_sh '$data')"
}

function deploy {
    local host=${DEPLOY_HOST:-francois@pi5}
    local dir=${DEPLOY_DIR:-dev/fc-coach-notebook}
    local repo=${DEPLOY_DATA_REPO:-git@github.com:pconnan/data-coaching.git}
    set -o pipefail
    cd "$(dirname "${BASH_SOURCE[0]}")"
    tar --exclude-from=.dockerignore -czf - . | ssh "$host" "set -e
        data=~/fc/data/apps/fc-coach-notebook/data
        rm -rf ~/$dir/app
        mkdir -p ~/$dir/app ~/fc/data/apps/fc-coach-notebook
        tar -xzf - -C ~/$dir/app
        if [ -d \$data/.git ]; then
            $(_data_sync_sh '$data')
        else
            GIT_SSH_COMMAND='ssh -o StrictHostKeyChecking=accept-new' git clone $repo \$data
        fi
        ~/fc/home_pi5/docker/run.sh up -d --build fc-coach-notebook
        docker image prune -f"
    echo "http://pi5:3200"
}

function pull {
    local host=${DEPLOY_HOST:-francois@pi5}
    ssh "$host" "set -e
        data=~/fc/data/apps/fc-coach-notebook/data
        GIT_SSH_COMMAND='ssh -o StrictHostKeyChecking=accept-new' git -C \$data pull --rebase -q"
    echo "data à jour sur pi5"
}

### Usage

function __fc_help {
    args=$(awk '/^function [^_].*/{args=args "|" $2} END {print substr(args, 2)}' $@)
    echo "Usage $1 ($args)"
    exit 1
}

function _help {
    __fc_help ${BASH_SOURCE[0]}
}

${1:-_help} "${@:2}"
