import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Price } from '@/components/ui/Price';

describe('Price', () => {
  it('shows the price and the struck-through regular price on sale', () => {
    render(<Price price="15" regularPrice="20" onSale />);
    expect(screen.getByText('$15.00')).toBeInTheDocument();
    expect(screen.getByText('$20.00')).toHaveClass('line-through');
  });

  it('prefixes "From" for products priced by their options', () => {
    render(<Price price="5" from />);
    expect(screen.getByText('From $5.00')).toBeInTheDocument();
  });

  it('renders nothing for a product without a price', () => {
    const { container } = render(<Price price="" regularPrice="" onSale={false} />);
    expect(container).toBeEmptyDOMElement();
  });
});
