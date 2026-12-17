---
name: gh-issue
description: Write a GitHub issue that an agent can start from, show the draft, and publish it after the approval of USER. Use when USER asks for an issue, or wants to record an idea, a bug, or a task on GitHub for later. Do not use for work that USER wants now.
---

# Write a GitHub Issue

`USER` is the person who directs the session.

This skill requires [gh-fix-ci](../gh-fix-ci/SKILL.md) and [deslop-writing](../deslop-writing/SKILL.md). Install them alongside this skill.
Read [GitHub access](../gh-fix-ci/references/github-access.md) first. It gives the rules for the project, the login, the shell, and questions.

The reader of the issue is an agent that has only the issue and the project.
Publish nothing before USER sees the draft and approves it. Do not start the work of the issue.

## Read the project

1. Read the instructions of the project and the code, the tests, and the documents that the subject touches. Find what happens today and which file does it.
2. Look for the same subject in open and closed issues and pull requests. Use two or more different search texts:

   ```sh
   gh issue list --repo <owner>/<repo> --state all --limit 30 --search '<words>' --json number,title,state,url
   gh pr list --repo <owner>/<repo> --state all --limit 30 --search '<words>' --json number,title,state,url
   ```

   Read each result that can have the same subject.
3. Look for issue forms and templates in `.github/ISSUE_TEMPLATE/`. Run `gh label list --repo <owner>/<repo> --limit 200 --json name,description`.

## Ask one time

Ask at most one round of questions. Ask only what the project cannot answer and what changes the result.
If an issue or a pull request has the same subject, show it. Ask whether to add a comment there or to write a new issue.
When USER does not know an answer, put the question in "Open questions". If nothing is missing, ask nothing.

## Write the draft

The title names the result. Without a form, the body has these sections:

- **Goal:** who needs the change, and why.
- **Today:** what happens now, with its source as `path:line`.
- **Wanted result:** each requirement with one example and one check. An example gives the input or the state, and the exact output or behavior.
- **Out of scope:** only when USER named a limit.
- **Open questions:** each question with what it changes.

With a form, use the form that fits. Write each field as a `###` heading with the label of the field. Put the content above into the fields that fit. Do not tick a box in which a person makes a statement.
Use the labels of the form and other labels only when they exist in the project.

Keep the facts of the project, the words of USER, and your suggestions apart. Mark a suggestion as a suggestion.

The draft contains none of these:

- A password, a token, or a different secret.
- A private path, such as a home folder, or the name of a machine. Use paths from the root of the project.
- A name or a text of a different private project.
- Personal data that the work does not need.

Then read the draft as that reader. If the reader must guess a file, a value, or a result, add the fact or an open question.
Apply `deslop-writing` to the title and the body.

## Get the approval

Save the body and show the draft. Follow "Ask USER" in [GitHub access](../gh-fix-ci/references/github-access.md#ask-user). The message has the project and its visibility, the title, the full body, and the labels. For a comment, it has the issue number and the full text.
Then ask with the path of the file: publish, change the draft, or do not publish. Publish only the exact text that USER approved. After each change, show the draft again and ask again.

- **Publish:** run one of these commands. Read the result on GitHub and compare the title and the text with the draft. Correct a difference to the approved text. Give USER the link, and remove the file.

  ```sh
  gh issue create --repo <owner>/<repo> --title '<title>' --body-file <file> --label '<label>'
  gh issue comment <number> --repo <owner>/<repo> --body-file <file>
  ```

- **Do not publish:** keep the file and give its path.
