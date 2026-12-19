import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { brand } from '../../brand/brand';
import { handlers, server } from '../../test/msw';

function renderAt(path: string) {
  return render(<App history={createMemoryHistory({ initialEntries: [path] })} />);
}

describe('the sign-in page', () => {
  it('shows the app name, the full society name and the darśana photo', async () => {
    server.use(handlers.me(null), handlers.refreshFails());
    renderAt('/sign-in');

    // find… first: the router resolves the route asynchronously.
    expect(await screen.findByRole('heading', { name: brand.appName })).toBeInTheDocument();
    expect(screen.getByText(brand.orgFullName)).toBeInTheDocument();
    // jsdom ignores <source>, so it "shows" the <img> fallback: the phone crop.
    expect(screen.getByRole('img', { name: brand.images.darshanWide.alt })).toHaveAttribute(
      'src',
      brand.images.darshanWide.src,
    );
  });
});
