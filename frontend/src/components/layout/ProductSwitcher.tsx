import { useEffect, useState } from 'react';
import { InputAdornment, MenuItem, TextField } from '@mui/material';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import { useDispatch, useSelector } from 'react-redux';
import api from '../../services/api';
import type { AppDispatch, RootState } from '../../app/store';
import { setProductSlug } from '../../app/uiSlice';
import type { Paginated, Product } from '../../types/api';

/** Top-bar product switcher: All Products / each registry product. */
export default function ProductSwitcher() {
  const dispatch = useDispatch<AppDispatch>();
  const productSlug = useSelector((state: RootState) => state.ui.productSlug);
  const [products, setProducts] = useState<Product[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api.get<Paginated<Product>>('/products/', { params: { page_size: 100 } });
        if (!cancelled) setProducts(res.data.results ?? []);
      } catch {
        if (!cancelled) setProducts([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Reset a stale selection (product deleted / not yet synced).
  useEffect(() => {
    if (products.length && productSlug !== 'all' && !products.some((p) => p.slug === productSlug)) {
      dispatch(setProductSlug('all'));
    }
  }, [products, productSlug, dispatch]);

  return (
    <TextField
      select
      size="small"
      value={productSlug}
      onChange={(e) => dispatch(setProductSlug(e.target.value))}
      aria-label="Active product"
      sx={{
        // Mobile: grow into the free top-bar space so the selected product
        // name (e.g. "Webryxon ERP") isn't truncated; fixed width ≥sm.
        width: { sm: 178 },
        flexGrow: { xs: 1, sm: 0 },
        flexShrink: 1,
        minWidth: 0,
        '& .MuiSelect-select': { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      }}
      slotProps={{
        select: { displayEmpty: true },
        input: {
          startAdornment: (
            <InputAdornment position="start" sx={{ ml: 0.25, display: { xs: 'none', sm: 'flex' } }}>
              <Inventory2OutlinedIcon fontSize="small" color="primary" />
            </InputAdornment>
          ),
        },
      }}
    >
      <MenuItem value="all">All Products</MenuItem>
      {products.map((product) => (
        <MenuItem key={product.slug} value={product.slug}>
          {product.name}
        </MenuItem>
      ))}
    </TextField>
  );
}
