import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getProductBySlug, ProductQueryError } from '@/lib/products';
import { createUpdateCartSchema } from '@/lib/cart-schema';

// Strict Zod schema for cart mutations (validates slug format only; existence checked in handlers)
export const updateCartSchema = createUpdateCartSchema();

interface RawCartItem {
  slug?: string;
  quantity?: number;
}

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let adminSupabase;
    try {
      adminSupabase = createAdminClient();
    } catch (configErr) {
      console.error(
        '[Cart GET] Supabase admin client unavailable:',
        configErr instanceof Error ? configErr.message : configErr
      );
      return NextResponse.json(
        { error: 'Cart service is temporarily unavailable.' },
        { status: 503 }
      );
    }

    const { data: cartRecord, error } = await adminSupabase
      .from('carts')
      .select('items')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error && error.code !== 'PGRST116') {
      console.error('[Cart Fetch Error]', error.code, error.message);
      return NextResponse.json(
        { error: 'Unable to load your saved cart right now.' },
        { status: 503 }
      );
    }

    const rawItems: RawCartItem[] =
      cartRecord?.items && Array.isArray(cartRecord.items)
        ? (cartRecord.items as RawCartItem[])
        : [];

    const validatedItems = [];
    let droppedCount = 0;

    for (const raw of rawItems) {
      if (!raw || !raw.slug) continue;
      const product = await getProductBySlug(raw.slug);
      if (!product || product.isActive === false) {
        droppedCount += 1;
        continue;
      }
      validatedItems.push({
        product,
        quantity: Math.min(10, Math.max(1, Number(raw.quantity) || 1)),
      });
    }

    // Prune invalid items from server if any were dropped
    if (droppedCount > 0 && adminSupabase) {
      try {
        await adminSupabase.from('carts').upsert({
          user_id: user.id,
          items: validatedItems.map((i) => ({
            slug: i.product.slug,
            quantity: i.quantity,
          })),
          updated_at: new Date().toISOString(),
        });
      } catch {}
    }

    return NextResponse.json({
      items: validatedItems,
      droppedCount,
    });
  } catch (err: unknown) {
    if (err instanceof ProductQueryError) {
      console.error('[Cart GET] Product catalogue query failed:', err.message);
      return NextResponse.json(
        { error: 'Product catalogue is temporarily unavailable. Please try again later.' },
        { status: 503 }
      );
    }
    console.error('[Cart GET Exception]', err);
    return NextResponse.json({ items: [], droppedCount: 0 });
  }
}

export async function PUT(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const validation = updateCartSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: validation.error.issues[0].message, issues: validation.error.issues },
        { status: 400 }
      );
    }

    const { items: cleanItems } = validation.data;

    // Reject inactive products from being persisted in the cart
    for (const item of cleanItems) {
      const prod = await getProductBySlug(item.slug);
      if (!prod || prod.isActive === false) {
        return NextResponse.json(
          { error: `Product is not available for purchase: ${item.slug}` },
          { status: 400 }
        );
      }
    }

    let adminSupabase;
    try {
      adminSupabase = createAdminClient();
    } catch (configErr) {
      console.error(
        '[Cart PUT] Supabase admin client unavailable:',
        configErr instanceof Error ? configErr.message : configErr
      );
      return NextResponse.json(
        { error: 'Cart service is temporarily unavailable.' },
        { status: 503 }
      );
    }

    const { error } = await adminSupabase.from('carts').upsert({
      user_id: user.id,
      items: cleanItems,
      updated_at: new Date().toISOString(),
    });

    if (error) {
      console.error('[Cart Upsert Error]', error.code, error.message);
      return NextResponse.json(
        { error: 'Unable to save your cart right now.' },
        { status: 503 }
      );
    }

    return NextResponse.json({ success: true, count: cleanItems.length });
  } catch (err: unknown) {
    if (err instanceof ProductQueryError) {
      console.error('[Cart PUT] Product catalogue query failed:', err.message);
      return NextResponse.json(
        { error: 'Product catalogue is temporarily unavailable. Please try again later.' },
        { status: 503 }
      );
    }
    console.error('[Cart PUT Exception]', err);
    return NextResponse.json(
      { error: 'Failed to save cart. Please try again later.' },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const adminSupabase = createAdminClient();
    await adminSupabase.from('carts').delete().eq('user_id', user.id);

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    console.error('[Cart DELETE Exception]', err);
    return NextResponse.json(
      { error: 'Failed to clear cart. Please try again later.' },
      { status: 500 }
    );
  }
}
