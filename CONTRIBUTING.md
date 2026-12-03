# Contributing

Thanks for your interest in Sedulur!

## Workflow

1. Open an issue before large changes, so we agree on the direction before you start coding.
2. Fork the repo and branch off `main`.
3. Run the project locally (see [Self-hosting](./README.md#self-hosting)). Google credentials are optional: without them the app runs with on-device data and the example tree.
4. Make sure every check passes before opening a pull request:

   ```sh
   pnpm check
   pnpm test:unit --run
   pnpm test:e2e
   ```

## Code guidelines

- Mobile first. Test at 360 px and 320 px wide; the e2e suite runs both.
- All user-facing text goes through Paraglide (`messages/id.json` and `messages/en.json`). Indonesian is the default language, so add both.
- The server never stores tree content. Keep new features in the browser and Google Drive; the Worker is only for OAuth and small cached proxies.
- The files in a user's Drive are the long-term format. Changes to the data model must keep reading older files.
- Write comments only to explain _why_, not to repeat what the code does.
- Never commit secrets, `.dev.vars`, or real family data. Use the example tree or invented names in tests and screenshots.

## License of contributions

Sedulur is licensed under the AGPL-3.0-or-later. By submitting a pull request you agree that your contribution is released under the same license.

## Reporting bugs

Use the **Bug report** template when opening an issue. For security issues, follow [SECURITY.md](./SECURITY.md).
