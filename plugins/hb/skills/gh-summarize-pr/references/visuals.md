# Visual Capture and Storage

Skip visuals for a change that USER cannot see, such as a refactor. Such a change also gets no diagram.

For a visible change, capture real images. Capture a short demo when motion or interaction matters.
A terminal screen also needs an image, for example a render of its output with the colors. Use a text capture only when no image is possible, and state why.
Use a diagram of a visible change when it explains relevant behavior or relationships. Skip decorative images and irrelevant visuals.

## Capture

1. Find the repository's existing app launch or rendering procedure.
2. Use the captured head's code for the result. Run the app or rendering harness with representative data.
3. Show the changed states. For a state that existed before the change, show one image before and one after. Use the code of the base for the image before.
4. Inspect each capture for readability and accurate content before publishing it.
5. State what each capture shows. Label test data, fixture-driven renders, historical captures, and device limitations accurately.

This workflow permits running the app or rendering harness. It does not require running test suites.
If capture is unavailable, report the specific limit. Do not fabricate an image or claim a capture succeeded.
Preserve useful existing visuals. Refresh those affected by subsequent changes, and label retained historical captures.

## Store

Follow the repository's existing PR asset convention when one exists.
Otherwise, use a separate `pr-assets/<head-branch>` branch in the repository that owns the PR head.
Store only the selected PR assets there. Do not add them to the feature diff.
Create an asset commit without switching or changing the working tree of USER.
Use Git plumbing or an isolated temporary checkout. Remove the temporary checkout afterward.

For an existing asset branch, preserve its history and previous assets. Push normally without force or overwriting concurrent changes.
Before the push, do the [check of the Git setup](../../gh-fix-ci/references/github-access.md#check-the-git-setup). In an unusual setup, push no assets. Report the setting, and continue without the new images.
Push only the asset commit, with each part of this command. Without a part, a Git setting of USER can also publish other branches, tags, or submodules:

```sh
git push --no-follow-tags --no-recurse-submodules <remote> <asset-sha>:refs/heads/<asset-branch>
```

Check the remote state again if the push fails. Do not replace another writer's work.
Keep the repository's access restrictions. Do not create public releases, tags, repositories, or external hosting for images.

Use immutable image URLs containing the full asset commit SHA.
For github.com, the form is `https://raw.githubusercontent.com/<OWNER>/<REPO>/<asset-sha>/<path>`.
Encode path components when needed. Use the hosting provider's equivalent URL for an existing alternative convention.
Check that each link serves the expected image with the repository's intended access.
An anonymous access failure does not establish whether authenticated readers can access a private image.
If upload or reader access fails, report it. Do not silently change the repository's visibility or hosting service.

## Present

Put Visuals first in the body, above Changes, and keep it visible. Give each image meaningful alt text and a short caption.
State capture provenance and coverage without claiming real-device testing from fixture-only renders.
For motion, embed a supported animation or link to the playable demo with a description.
Preserve published assets as deliverables. Remove unused captures and temporary resources after checking the result.
