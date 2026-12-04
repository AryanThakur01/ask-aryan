# Security Policy

## Reporting a Vulnerability

**Do NOT open a public GitHub issue for security vulnerabilities.**

Please report them privately via **Email:** aryan197297@gmail.com

### What to include

- Description of the vulnerability
- Steps to reproduce
- Potential impact
- Suggested fix (if any)

### What to expect

- **Credits** for your report in the release notes

## Security Best Practices for Contributors

- Never commit secrets, tokens, or credentials
- Always use `.env.example` for environment variable templates
- Validate and sanitize all user inputs
- Use parameterized queries to prevent SQL injection
- Keep dependencies updated (Dependabot is configured)
- Follow the principle of least privilege
