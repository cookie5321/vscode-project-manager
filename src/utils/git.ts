/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Alessandro Fragnani. All rights reserved.
 *  Licensed under the GPLv3 License. See License.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import fs = require("fs");
import path = require("path");

/**
 * Gets the git directory of a project. Throws if the project has no `.git`.
 * @param projectPath The path to the project directory
 * @returns The git directory, or undefined if `.git` is a file without a valid `gitdir: ` reference
 */
function getGitDir(projectPath: string): string | undefined {
    const gitPath = path.join(projectPath, ".git");
    if (!fs.statSync(gitPath).isFile()) {
        return gitPath;
    }

    // Handle git worktrees and submodules where .git is a file pointing to the actual git directory
    const gitFileContent = fs.readFileSync(gitPath, "utf8").trim();
    return gitFileContent.startsWith("gitdir: ") ? path.resolve(projectPath, gitFileContent.substring(8)) : undefined;
}

/**
 * Gets the current git branch for a given project path.
 * @param projectPath The path to the project directory
 * @returns The branch name, or undefined if not a git repo or in detached HEAD state
 */
export function getGitBranch(projectPath: string): string | undefined {
    try {
        const gitDir = getGitDir(projectPath);
        if (!gitDir) {
            return undefined;
        }

        const headPath = path.join(gitDir, "HEAD");
        if (!fs.existsSync(headPath)) {
            return undefined;
        }

        const headContent = fs.readFileSync(headPath, "utf8").trim();

        // Check if HEAD points to a branch (ref: refs/heads/branch-name)
        if (headContent.startsWith("ref: refs/heads/")) {
            return headContent.substring(16);
        }

        // Detached HEAD state (contains commit hash) - return undefined
        return undefined;
    } catch (e) {
    // Silently fail for any errors
        return undefined;
    }
}

/**
 * Gets when HEAD last moved (commit, checkout, merge, pull, rebase, reset, stash, clone, worktree add),
 * from the last entry of its reflog. Unlike file times, it isn't touched by status, fetch or gc.
 * @param projectPath The path to the project directory
 * @returns The time in milliseconds, or undefined if not a git repo or it has no reflog
 */
export function getGitLastActivity(projectPath: string): number | undefined {
    try {
        const gitDir = getGitDir(projectPath);
        if (!gitDir) {
            return undefined;
        }

        const fd = fs.openSync(path.join(gitDir, "logs", "HEAD"), "r");
        try {
            // entries are appended, and a single entry is far smaller than the tail
            const size = fs.fstatSync(fd).size;
            const tail = Buffer.alloc(Math.min(size, 4096));
            fs.readSync(fd, tail, 0, tail.length, size - tail.length);
            // last line: `<old> <new> <name> <<email>> <seconds> <timezone>[\t<message>]`
            const seconds = / (\d+) [+-]\d{4}(\t.*)?$/.exec(tail.toString("utf8").trimEnd())?.[ 1 ];
            return seconds ? Number(seconds) * 1000 : undefined;
        } finally {
            fs.closeSync(fd);
        }
    } catch {
        // no `.git` or no reflog
        return undefined;
    }
}

/**
 * Gets the main repository path of a linked git worktree.
 * @param projectPath The path to the project directory
 * @returns The real path of the main working tree, or undefined if not a linked worktree
 * (regular repo, submodule, or worktree of a bare repository)
 */
export function getGitWorktreeMainPath(projectPath: string): string | undefined {
    try {
        const gitFileContent = fs.readFileSync(path.join(projectPath, ".git"), "utf8").trim();
        if (!gitFileContent.startsWith("gitdir: ")) {
            return undefined;
        }
        const gitDir = path.resolve(projectPath, gitFileContent.substring(8));
        // only linked worktrees have `commondir` (submodules don't)
        const commonDir = path.resolve(gitDir, fs.readFileSync(path.join(gitDir, "commondir"), "utf8").trim());
        if (path.basename(commonDir) !== ".git") {
            return undefined;
        }
        return fs.realpathSync(path.dirname(commonDir));
    } catch {
        // `.git` is a directory, or not a worktree
        return undefined;
    }
}
